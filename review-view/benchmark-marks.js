const assert = require('node:assert/strict');
const {execFileSync} = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {chromium} = require('playwright');
const {start} = require('./server');

const runs = Number(process.argv[2] ?? 5);
assert(Number.isSafeInteger(runs) && runs > 0);
const file = 'store.cpp';
const base = Array.from({length:500},(_,i)=>
  `int read_${i}(int key) {\n  const int value = lookup(key, ${i});\n  return value;\n}\n`).join('');
const partial = base.replace('  return value;', '  record(value);\n  return value;');
const both = partial.replace('lookup(key, 1);','lookup(key, 1);\n  notify(value);');
const head = both+'int size() { return count(); }\n';

function stats(values) {
  const sorted = values.toSorted((a,b)=>a-b);
  const mid = Math.floor(sorted.length/2);
  const median = (sorted[mid]+sorted[sorted.length-1-mid])/2;
  return `${median.toFixed(1)} (${sorted[0].toFixed(1)}-${sorted.at(-1).toFixed(1)})`;
}

async function benchmark() {
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(),'runes-marks-'));
  const git = (...args)=>execFileSync('git',args,{cwd,encoding:'utf8',stdio:'pipe'});
  let browser, server;
  try {
    git('init','-b','main');
    fs.writeFileSync(path.join(cwd,file),base);
    git('add',file);
    git('-c','user.name=Benchmark','-c','user.email=bench@example.invalid','commit','--no-gpg-sign','-m','base');
    git('switch','-c','topic');
    fs.writeFileSync(path.join(cwd,file),head);
    server = await start(cwd,'main');
    browser = await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
    const page = await browser.newPage();
    const errors = [];
    page.on('pageerror',e=>errors.push(e.message));
    await page.goto(server.url);
    const code = page.locator('#code');
    const cell = n=>code.locator(`[data-column-number="${n}"][data-line-type="change-addition"]`);
    await cell(3).waitFor();
    const engine = await page.locator('#engine').inputValue();
    console.log({engine,runs,baseLines:2000,addedLines:3});
    const samples = {};
    async function click(scope,review,line,expected,measure) {
      const name = `${scope} ${review ? 'review' : 'reopen'}`;
      if (scope === 'line') await code.locator(`[data-line="${line}"][data-line-type="change-addition"]`).hover();
      const button = scope === 'file' ? code.locator('.check') :
        code.locator(`.gutter[aria-label="${review ? 'Review' : 'Reopen'} line"]`);
      // Exclude Playwright actionability waits. Marks change before the save;
      // allow a frame to present them.
      await page.evaluate(line=>{
        performance.clearResourceTimings();
        window.elapsed = null;
        const root = document.querySelector('#code diffs-container').shadowRoot;
        const cell = ()=>root.querySelector(
          `[data-column-number="${line}"][data-line-type="change-addition"]`).hasAttribute('data-done');
        const before = cell();
        window.addEventListener('click',()=>{
          const start = performance.now();
          const frame = ()=>requestAnimationFrame(()=>{
            if (cell() === before) return frame();
            requestAnimationFrame(()=>{window.elapsed = performance.now()-start});
          });
          frame();
        },{once:true,capture:true});
      },line);
      const [response] = await Promise.all([
        page.waitForResponse(r=>r.request().method()==='PUT'),button.click()
      ]);
      assert.equal(response.status(),200);
      const total = await (await page.waitForFunction(()=>window.elapsed)).jsonValue();
      const puts = await page.evaluate(url=>performance.getEntriesByName(url).map(e=>e.duration),response.url());
      assert.equal(puts.length,1);
      assert.equal(await cell(line).evaluate(e=>e.hasAttribute('data-done')),review);
      const ref = git('for-each-ref','--format=%(refname)','refs/review-runes').trim();
      assert.ok(ref);
      assert.ok(git('show',`${ref}:${file}`)===expected,`${name}: incorrect checkpoint`);
      assert.deepEqual(errors,[]);
      if (measure) (samples[name] ??= []).push({total,put:puts[0]});
    }
    for (let i=0;i<=runs;i++) {
      await click('file',true,3,head,i);
      await click('file',false,3,base,i);
      await click('line',true,3,partial,false);
      await click('line',true,8,both,i);
      await click('line',false,8,partial,i);
      await click('line',false,3,base,false);
    }
    console.log('ms: median (min-max), one warmup excluded');
    console.table(Object.entries(samples).map(([action,rows])=>({
      action,clickToFrame:stats(rows.map(r=>r.total)),put:stats(rows.map(r=>r.put)),
      verified:rows.length,errors:errors.length
    })));
  } finally {
    await browser?.close();
    server?.close();
    fs.rmSync(cwd,{recursive:true,force:true});
  }
}

benchmark().catch(error=>{console.error(error);process.exitCode=1});
