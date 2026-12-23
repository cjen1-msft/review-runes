const assert = require('node:assert/strict');
const {execFileSync} = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {chromium} = require('playwright');
const {start} = require('./server');
const {review} = require('../review-staging/review');

async function check() {
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(),'runes-view-'));
  const git = (...args) => execFileSync('git',args,{cwd,encoding:'utf8',stdio:'pipe'});
  const write = (name,text) => fs.writeFileSync(path.join(cwd,name),text);
  const file = 'sample.txt';
  const original = Array.from({length:300},(_,i)=>`original ${i+1}\n`);
  const added = ['<b>literal & text</b>\n','second\n','third\n'];
  const head = [original[0],...added,...original.slice(1,10),'new A\n','new B\n',
    ...original.slice(12,20),...original.slice(22)].join('');
  let server, browser;
  try {
    git('init','-b','main');
    git('config','user.name','Review Test');
    git('config','user.email','review@example.invalid');
    git('config','commit.gpgsign','false');
    const cppBase = [
      'namespace ccf {',
      'class NetworkIdentitySubsystem {',
      'public:',
      '  void start_pq_chain(const CurrentServiceIdentity& current)',
      '  {',
      ...Array.from({length: 30}, (_, i) => `    int pad_a_${i} = ${i};`),
      '    if (pq_key == nullptr)',
      '    {',
      '      old_deleted_check_1();',
      '      old_deleted_check_2();',
      '      old_deleted_check_3();',
      '    }',
      ...Array.from({length: 30}, (_, i) => `    int pad_b_${i} = ${i};`),
      '  }',
      '',
      '  void process_pq_endorsement(',
      '    const std::optional<CoseEndorsement>& pq_endorsement,',
      '    const CoseEndorsement& classical) const noexcept',
      '  {',
      ...Array.from({length: 40}, (_, i) => `    int pad_c_${i} = ${i};`),
      '    start_pq_chain(current);',
      ...Array.from({length: 30}, (_, i) => `    int pad_d_${i} = ${i};`),
      '  }',
      '};',
      '}'
    ];
    const cppHead = [
      ...cppBase.slice(0, 37),
      '      new_pq_check_1();',
      '      new_pq_check_2();',
      ...cppBase.slice(40)
    ];
    write(file,original.join(''));
    write('split.txt',original.join(''));
    write('subsystem.h',cppBase.join('\n')+'\n');
    write('context.txt','untouched\nsource context\n');
    fs.mkdirSync(path.join(cwd,'docs'));
    write('docs/read me.txt','unchanged nested source\n');
    write('quote.cpp','void verify_receipts() {\n'+'  check();\n'.repeat(504)+'  verify();\n}\n');
    git('add','.');
    git('commit','-m','base');
    git('switch','-c','topic');
    const insert = Array.from({length:35},(_,i)=>`replacement ${79+i}\n`);
    write('split.txt',[...original.slice(4,82),...insert,...original.slice(83)].join(''));
    write('subsystem.h',cppHead.join('\n')+'\n');
    write('wide.txt','x'.repeat(7996)+'TAIL\n'+'short\n'.repeat(3000));
    fs.mkdirSync(path.join(cwd,'sub'));
    write('sub/z.bin','\0binary');
    git('add','.');
    git('commit','-m','topic');
    write(file,'local edit\n');
    git('add',file);
    write(file,head);
    const index = git('ls-files','--stage');
    fs.mkdirSync(path.join(cwd,'.vscode','semantic-views'),{recursive:true});
    write('.vscode/semantic-views/Walk.svg',`<svg xmlns="http://www.w3.org/2000/svg" width="240" height="240">
      <text y="20" style="fill:#225533;display:none" data-file="${file}" data-line="200" data-open="review">Outside the hunk</text>
      <text y="50" data-file="${file}" data-line="2" data-open="review">First addition</text>
      <text y="80" data-file="context.txt" data-line="2">Source</text>
      <text y="110" data-file="${file}" data-line="201" data-open="review">Nearby</text>
      <text y="140" data-file="context.txt" data-line="1">Earlier source</text>
      <text y="170" data-file="split.txt" data-line="90" data-open="review">Replacement</text>
      <text y="200" data-file="quote.cpp" data-line="506">Verify receipt</text>
      <text y="230" data-file="${file}" data-line="235" data-open="review">Below</text>
    </svg>`);

    write('.vscode/semantic-views/Zoom.dot',`digraph {
      subgraph cluster_start { label="Start"; a [label="Addition" file="${file}" line=2] }
      a -> b
    }`);
    write('.vscode/semantic-views/Zloop.dot',`digraph {
      subgraph cluster_old {
        label="Before"; color="#cc3344"
        a [label="Old A" file="${file}" line=11 side=old]
        a -> stop [style=invis]
      }
      subgraph cluster_new {
        label="After"; color="#338844"; fillcolor="#e0f0e0"; fontcolor="#225533"
        b [label="Pause" file="${file}" line=14 color="#127744" fillcolor="#223344" fontcolor=white]
        b -> resume
        resume -> b [label="Retry" color="#cc3344" fontcolor="#993311"]
      }
    }`);
    server = await start(cwd,'main');
    browser = await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
    const page = await browser.newPage({viewport:{width:1050,height:700}});
    page.setDefaultTimeout(30000);
    // Playwright can lose requests sent while it removes its last route, so always keep one.
    await page.route('**/never-requested',route=>route.continue());
    const errors = [];
    page.on('pageerror',error=>errors.push(error.message));
    const container = name => page.locator('#code diffs-container').filter({has:page.locator(`.check[data-file="${name}"]`)});
    const sample = container(file);
    const row = n => sample.locator(`[data-line="${n}"]:not([data-line-type="change-deletion"])`);
    const gutter = (n,side) => sample.locator(`[data-column-number="${n}"][data-line-type="change-${side}"]`);
    const tick = name => page.locator(`#paths .check[data-file="${name}"]`);
    const save = async locator => {
      const saved = page.waitForResponse(r=>r.request().method()==='PUT');
      await locator.click();
      assert.equal((await saved).status(),200);
      await page.locator('#refresh:enabled').waitFor();
    };
    const map = page.frameLocator('iframe');
    const openReview = () => review(cwd,'main',{worktree:true});
    const marks = () => openReview().text(file);
    await page.setViewportSize({width:640,height:700});
    await page.route('**/diagrams',route=>route.fulfill({json:[]}));
    await page.goto(server.url);
    await row(2).waitFor();
    await map.getByText('No diagrams',{exact:false}).waitFor();
    const left = await page.locator('iframe').boundingBox();
    const right = await page.locator('section').boundingBox();
    assert.ok(left.x + left.width <= right.x);
    await page.locator('#files').click();
    await page.locator('#browser summary').filter({hasText:'docs'}).click();
    await page.locator('#browser button[title="docs/read me.txt"]').click();
    await page.locator('#detail [data-line="1"]').filter({hasText:'unchanged nested source'}).waitFor();
    await page.locator('#browser button[title="sample.txt"]').click();
    await page.locator('#detail [data-line="2"]').filter({hasText:added[0].trim()}).waitFor();
    assert.equal(await page.locator('#browser .check, #detail .gutter').count(),0);
    assert.equal(git('for-each-ref','refs/review-runes/'),'');
    await page.locator('#tracker').click();
    await page.locator('#paths').waitFor();
    await page.locator('#paths button[title="sample.txt"]').click();
    assert.ok(await page.locator('iframe').isHidden());
    assert.ok(await row(2).isVisible());
    await page.unroute('**/diagrams');
    await page.setViewportSize({width:1050,height:700});
    await page.goto(server.url);
    await row(2).waitFor();
    assert.equal(await page.locator('#diff').textContent(),file);
    assert.ok(await page.locator('footer').isHidden());
    const trackerTab = page.locator('#tracker');
    await trackerTab.dragTo(page.locator('section'),{targetPosition:{x:20,y:240}});
    await page.locator('#paths').waitFor();
    await page.locator('#diagrams').click();
    await page.locator('iframe').waitFor();
    await page.locator('#paths').waitFor();
    assert.ok(await row(2).isVisible());
    await trackerTab.dragTo(page.locator('#diagrams'));
    await page.locator('#diagrams').click();
    await page.locator('#paths').waitFor({state:'hidden'});
    assert.equal(await row(2).textContent(),added[0].trim());
    const find = page.locator('input[data-search]:visible');
    assert.equal(await row(301).count(),0);
    await map.locator('select').press('Control+f');
    await find.waitFor();
    await page.keyboard.insertText('original 300');
    await row(301).waitFor();
    await page.keyboard.press('Escape');
    await find.waitFor({state:'hidden'});
    await page.locator('#diagrams').press('Control+f');
    await find.fill('original 11');
    await gutter(11,'deletion').waitFor();
    await page.keyboard.press('Escape');
    await map.locator('select').selectOption({label:'Zoom.dot'});
    const extra = '.vscode/semantic-views/Extra.dot';
    write(extra,'digraph { newStep }');
    await map.locator('option').filter({hasText:'Extra.dot'}).waitFor({state:'attached'});
    assert.equal(await map.locator('select').inputValue(),'Zoom.dot');
    await map.locator('[data-file="sample.txt"]').click();
    await sample.locator('[data-linked][data-line="2"]').waitFor();
    const sidebar = page.frames().find(frame=>frame.url()===server.url+'map');
    await sidebar.evaluate(()=>parent.postMessage({target:{file:'sample.txt',open:'review',line:0}},'*'));
    await page.getByText('Invalid diagram link.').waitFor();
    await map.locator('[data-file="sample.txt"]').click();
    await page.locator('#status').waitFor({state:'hidden'});
    await page.evaluate(()=>{
      window.received = new Promise(resolve=>window.addEventListener('message',()=>resolve(),{once:true}));
    });
    await sidebar.evaluate(()=>parent.postMessage({type:'resize'},'*'));
    await page.evaluate(()=>window.received);
    assert.equal(await page.locator('#status').textContent(),'');
    await map.locator('select').selectOption({label:'Extra.dot'});
    await map.getByText('newStep').waitFor();
    write(extra+'.tmp','digraph { savedStep }');
    fs.renameSync(path.join(cwd,extra+'.tmp'),path.join(cwd,extra));
    await map.getByText('savedStep').waitFor();
    fs.unlinkSync(path.join(cwd,extra));
    await map.getByText('First addition').waitFor();
    assert.equal(await map.getByText('Outside the hunk').evaluate(e=>getComputedStyle(e).fill),'rgb(34, 85, 51)');
    assert.equal(await sample.locator('[data-linked][data-line="2"]').count(),1);
    await map.locator('select').selectOption({label:'Zloop.dot'});
    await map.getByText('Retry').waitFor();
    assert.deepEqual(await map.locator('.cluster path').evaluateAll(paths=>paths.map(p=>p.getAttribute('stroke'))),
      ['#cc3344','#338844']);
    assert.equal(await map.locator('.edge').count(),2);
    const paint = locator=>locator.evaluate(e=>[getComputedStyle(e).fill,getComputedStyle(e).stroke]);
    const retry = map.locator('.edge').filter({hasText:'Retry'});
    assert.deepEqual(await paint(retry.locator('polygon')),['rgb(204, 51, 68)','rgb(204, 51, 68)']);
    assert.equal((await paint(retry.locator('text')))[0],'rgb(153, 51, 17)');
    const after = map.locator('.cluster').filter({hasText:'After'});
    assert.equal((await paint(after.locator('path')))[0],'rgb(224, 240, 224)');
    assert.equal((await paint(after.locator('text')))[0],'rgb(34, 85, 51)');
    await map.getByText('Pause').click();
    await sample.locator('[data-linked][data-line="14"]').waitFor();
    const pause = map.locator('.node[aria-current]');
    assert.deepEqual(await paint(pause.locator('path')),['rgb(34, 51, 68)','rgb(18, 119, 68)']);
    assert.equal((await paint(pause.locator('text').first()))[0],'rgb(255, 255, 255)');
    await map.getByText('Old A').click();
    await sample.locator('[data-linked][data-line="11"][data-line-type="change-deletion"]').waitFor();
    assert.equal(await gutter(11,'deletion').getAttribute('data-linked'),'');
    assert.equal(await row(11).getAttribute('data-linked'),null);
    assert.equal(marks(),original.join(''));
    assert.equal(await map.locator('[aria-current]').count(),1);
    await map.locator('select').selectOption({label:'Walk'});
    assert.equal(await page.locator('#code diffs-container').count(),1);
    assert.equal(await sample.locator('[data-expand-button]').count(),0);
    await row(30).waitFor();
    const mini = page.locator('#minimap canvas');
    const box = await mini.boundingBox();
    await mini.click({position:{x:10,y:box.height-3}});
    await row(301).waitFor();
    assert.ok(await page.locator('#code').evaluate(e=>e.scrollTop>0));
    await map.locator('[data-line="200"]').click();
    await sample.locator('[data-line="200"][data-linked]').waitFor();
    assert.equal(await page.getByRole('combobox',{name:'Comparison'}).count(),0);
    assert.equal(await row(200).textContent(),head.split('\n')[199]);
    assert.ok(await page.locator('#lines').isHidden());
    assert.ok(await page.locator('#change').isHidden());
    const expectPosition = async (line,fraction)=>{
      await page.waitForFunction(({line,fraction})=>{
        const pane = document.getElementById('code');
        const target = pane.querySelector('diffs-container')?.shadowRoot
          ?.querySelector(`[data-linked][data-line="${line}"]`)?.getBoundingClientRect();
        return target && Math.abs(target.y+target.height/2-pane.getBoundingClientRect().y
          -fraction*pane.clientHeight) <= 2;
      },{line,fraction});
    };
    await expectPosition(200,.5);
    const position = await row(200).boundingBox();
    const minimapChanges = await mini.evaluateHandle(canvas=>{
      const observer = new MutationObserver(()=>observer.changed=true);
      observer.observe(canvas,{attributes:true,attributeFilter:['width','height']});
      return observer;
    });
    await map.getByText('Nearby').click();
    await sample.locator('[data-line="201"][data-linked]').waitFor();
    assert.deepEqual(await row(200).boundingBox(),position);
    await map.getByText('Nearby').click();
    await expectPosition(201,.5);
    assert.equal(await sample.locator('[data-linked][data-line="200"]').count(),0);
    const scroll = () => page.locator('#code').evaluate(pane=>pane.scrollTop);
    const expectScroll = position => page.waitForFunction(
      y=>document.getElementById('code').scrollTop === y,position);
    await page.locator('#code').evaluate(pane=>pane.scrollTop+=75);
    const nearbyScroll = await scroll();
    await map.getByText('Below').click();
    await expectPosition(235,.9);
    await map.getByText('Nearby').click();
    await sample.locator('[data-line="201"][data-linked]').waitFor();
    await expectScroll(nearbyScroll);
    await map.getByText('Below').click();
    await expectPosition(235,.9);
    await map.getByText('Outside the hunk').click();
    await expectPosition(200,.1);
    await map.getByText('Outside the hunk').click();
    await expectPosition(200,.5);
    await map.getByText('Nearby').click();
    await sample.locator('[data-line="201"][data-linked]').waitFor();
    await map.getByText('Outside the hunk').click();
    await expectPosition(200,.5);
    // Keep both adjacent lines outside the band so neither departure creates a breadcrumb.
    for (const [line,link,edge] of [[201,'Nearby',.96],[200,'Outside the hunk',.04]]) {
      await row(line).evaluate((row,edge)=>{
        const pane = document.getElementById('code');
        const rect = row.getBoundingClientRect();
        pane.scrollTop += rect.y+rect.height/2-pane.getBoundingClientRect().y-edge*pane.clientHeight;
      },edge);
      await map.getByText(link).click();
      await expectPosition(line,edge > .5 ? .9 : .1);
    }
    assert.ok(!await minimapChanges.evaluate(observer=>observer.changed));
    await minimapChanges.evaluate(observer=>observer.disconnect());
    const sourceLink = map.locator('[data-file="context.txt"][data-line="2"]');
    await page.locator('#code').evaluate(pane=>pane.scrollTop-=125);
    const beforeSource = await scroll();
    await map.getByText('Verify receipt').click();
    await page.locator('#detail [data-line="506"][data-linked]').waitFor();
    await map.getByText('Outside the hunk').click();
    await sample.locator('[data-line="200"][data-linked]').waitFor();
    await expectScroll(beforeSource);
    await map.getByText('Verify receipt').click();
    await page.locator('#fn-sticky').getByText('void verify_receipts() {',{exact:true}).waitFor();
    await page.locator('#detail').evaluate(pane=>pane.scrollTop=0);
    await page.locator('#fn-sticky').waitFor({state:'hidden'});
    await sourceLink.click();
    await page.locator('#detail [data-line="2"]').filter({hasText:'source context'}).waitFor();
    const sourceRow = await page.locator('#detail [data-line="2"]').elementHandle();
    await map.getByText('Earlier source').click();
    await page.locator('#detail [data-line="1"][data-linked]').waitFor();
    assert.ok(await sourceRow.evaluate(e=>e.isConnected));
    assert.ok(await page.locator('#detail .gutter').isHidden());
    assert.equal(git('for-each-ref','refs/review-runes/'),'');
    await map.locator('[data-file="sample.txt"][data-line="2"]').click();
    await row(2).waitFor();
    await row(30).waitFor();
    const cell = await row(2).elementHandle();
    await gutter(2,'addition').click({position:{x:30,y:8}});
    await page.locator('#lines').waitFor();
    const before = await fetch(server.url+'review');
    const headers = {'If-Match':before.headers.get('etag')};
    await save(page.locator('#lines'));
    await sample.locator('[data-column-number="2"][data-done]').waitFor();
    assert.ok(await cell.evaluate(e=>e.isConnected));
    assert.ok(await row(30).isVisible());
    assert.equal(await tick(file).count(),1);
    assert.ok(await tick(file).evaluate(e=>e.indeterminate));
    const stale = await fetch(server.url+'review?file=sample.txt&mode=remaining&scope=file',{method:'PUT',headers});
    assert.equal(stale.status,412);
    assert.equal(marks(),[original[0],added[0],...original.slice(1)].join(''));
    await row(2).hover();
    await save(sample.locator('.gutter[aria-label="Reopen line"]'));
    assert.equal(marks(),original.join(''));

    // A selection keeps its tick, but must not hide the tick on changes outside it.
    const label = name=>sample.locator(`.gutter[aria-label="${name}"]:visible`);
    await sample.locator('[data-column-number="8"][data-line-type^="context"]').click({position:{x:30,y:8}});
    await sample.locator('[data-column-number="8"][data-selected-line]').waitFor();
    assert.equal(await sample.locator('.gutter:visible').count(),0);
    await row(2).hover();
    await save(label('Review change (3 lines)'));
    assert.deepEqual(marks(),[original[0],...added,...original.slice(1)].join(''));
    await row(2).hover();
    await save(label('Reopen change (3 lines)'));
    await gutter(2,'addition').click({position:{x:30,y:8}});
    await label('Review selection').waitFor();
    await gutter(11,'deletion').hover();
    await label('Review change (4 lines)').waitFor();
    await row(2).hover();
    await save(label('Review selection'));
    assert.equal(marks(),[original[0],added[0],...original.slice(1)].join(''));
    await row(2).hover();
    await save(label('Reopen line'));
    assert.equal(marks(),original.join(''));

    // Marks show before the save returns, and quick clicks save in order.
    const held = [];
    let release;
    const gate = new Promise(resolve=>{release = resolve});
    await page.route('**/review?*',async route=>{
      held.push(route.request());
      await gate;
      await route.continue();
    });
    const done = ()=>sample.locator('[data-column-number][data-done]').evaluateAll(
      cells=>cells.map(c=>Number(c.dataset.columnNumber)));
    await gutter(2,'addition').click({position:{x:30,y:8}});
    await page.locator('#lines').click();
    await gutter(4,'addition').click({position:{x:30,y:8}});
    await page.locator('#lines').click();
    assert.deepEqual(await done(),[2,4]);
    assert.ok(await tick(file).evaluate(e=>e.indeterminate));
    assert.equal(marks(),original.join(''));
    assert.equal(held.length,1);
    const leave = ()=>page.evaluate(()=>window.dispatchEvent(new Event('beforeunload',{cancelable:true})));
    assert.equal(await leave(),false);
    const second = page.waitForResponse(r=>r.request().method()==='PUT' && r.request() !== held[0]);
    release();
    assert.equal((await second).status(),200);
    await page.unroute('**/review?*');
    assert.equal(marks(),[original[0],added[0],added[2],...original.slice(1)].join(''));
    assert.deepEqual(await done(),[2,4]);

    await page.waitForFunction(()=>window.dispatchEvent(new Event('beforeunload',{cancelable:true})));

    // If the server disagrees and reloading fails, the old marks keep their old ETag.
    const tags = [];
    let queued = Promise.withResolvers();
    await page.route('**/review*',async route=>{
      if (route.request().method() !== 'PUT') return route.abort();
      tags.push(route.request().headers()['if-match']);
      if (tags.length > 1) return route.abort();
      await queued.promise;
      await route.fulfill({json:{remaining:[],reviewed:[],progress:null},headers:{ETag:'"other"'}});
    });
    for (const n of [3,2]) {
      await gutter(n,'addition').click({position:{x:30,y:8}});
      await page.locator('#lines').click();
    }
    queued.resolve();
    await page.locator('#status[data-error]').waitFor();
    await gutter(3,'addition').click({position:{x:30,y:8}});
    await page.locator('#lines').click();
    await page.waitForFunction(()=>window.dispatchEvent(new Event('beforeunload',{cancelable:true})));
    assert.equal(tags.length,2);
    assert.equal(tags[1],tags[0]);
    await page.unroute('**/review*');
    await page.locator('#refresh:enabled').click();
    await page.locator('#refresh:enabled').waitFor();
    await gutter(2,'addition').waitFor();

    // A failed save withdraws it and the marks queued behind it, even if reloading fails.
    const saved = marks();
    let puts = 0;
    queued = Promise.withResolvers();
    await page.route('**/review*',async route=>{
      if (route.request().method() === 'PUT') {
        puts++;
        await queued.promise;
      }
      await route.abort();
    });
    await gutter(3,'addition').click({position:{x:30,y:8}});
    await page.locator('#lines').click();
    await gutter(2,'addition').click({position:{x:30,y:8}});
    await page.locator('#lines').click();
    assert.deepEqual(await done(),[3,4]);
    queued.resolve();
    await page.locator('#status[data-error]').waitFor();
    assert.deepEqual(await done(),[2,4]);
    assert.equal(puts,1);
    assert.equal(marks(),saved);
    await page.unroute('**/review*');
    await page.locator('#refresh').click();
    await page.locator('#refresh:enabled').waitFor();
    await gutter(2,'addition').waitFor();
    assert.deepEqual(await done(),[2,4]);
    for (const n of [2,4]) {
      await gutter(n,'addition').click({position:{x:30,y:8}});
      await save(page.locator('#lines'));
    }
    assert.equal(marks(),original.join(''));

    const drag = async (start,end) => {
      const from = await start.boundingBox();
      const to = await end.boundingBox();
      await page.mouse.move(from.x+30,from.y+6);
      await page.mouse.down();
      await page.mouse.move(to.x+30,to.y+6,{steps:3});
      await page.mouse.up();
    };
    await drag(gutter(3,'addition'),gutter(4,'addition'));
    await save(sample.locator('.gutter[aria-label="Review selection"]'));
    assert.equal(marks(),[original[0],...added.slice(1),...original.slice(1)].join(''));
    assert.equal(await gutter(2,'addition').getAttribute('data-done'),null);
    await drag(gutter(4,'addition'),gutter(3,'addition'));
    await save(sample.locator('.gutter[aria-label="Reopen selection"]'));
    assert.equal(marks(),original.join(''));
    await drag(gutter(3,'addition'),gutter(21,'deletion'));
    await save(sample.locator('.gutter[aria-label="Review selection"]'));
    const across = [...original];
    across.splice(20,1);
    across.splice(10,2,'new A\n','new B\n');
    across.splice(1,0,...added.slice(1));
    assert.equal(marks(),across.join(''));
    await drag(gutter(21,'deletion'),gutter(2,'addition'));
    await save(sample.locator('.gutter[aria-label="Review selection"]'));
    across.splice(1,0,added[0]);
    assert.equal(marks(),across.join(''));
    await drag(gutter(2,'addition'),gutter(21,'deletion'));
    await save(sample.locator('.gutter[aria-label="Reopen selection"]'));
    assert.equal(marks(),original.join(''));
    await drag(sample.locator('[data-column-number="12"]:not([data-line-type="change-deletion"])'),
      sample.locator('[data-column-number="16"]'));
    await page.mouse.move(100,100);
    assert.ok(await page.locator('#lines').isHidden());
    await save(sample.getByRole('button',{name:'Review change'}));
    assert.equal(await row(14).textContent(),'new A');
    const replaced = [...original];
    replaced.splice(10,2,'new A\n','new B\n');
    assert.equal(marks(),replaced.join(''));
    await gutter(21,'deletion').click({position:{x:30,y:8}});
    await save(page.locator('#lines'));
    replaced.splice(20,1);
    assert.equal(marks(),replaced.join(''));
    await drag(gutter(2,'addition'),gutter(3,'addition'));
    await save(page.locator('#lines').filter({hasText:'Review selection'}));
    replaced.splice(1,0,...added.slice(0,2));
    assert.equal(marks(),replaced.join(''));

    await map.locator('[data-file="split.txt"]').click();
    const split = container('split.txt');
    const number = n=>split.locator(`[data-column-number="${n}"][data-line-type="change-addition"]`);
    await split.locator('[data-linked][data-line="90"]').waitFor();
    await number(90).hover();
    await drag(number(90),number(95));
    await save(split.locator('.gutter[aria-label="Review selection"]'));
    const partial = [...original];
    partial.splice(83,0,...insert.slice(11,17));
    assert.equal(openReview().text('split.txt'),partial.join(''));
    assert.deepEqual(await split.locator('[data-column-number][data-done]').evaluateAll(
      cells=>cells.map(c=>Number(c.dataset.columnNumber))),[90,91,92,93,94,95]);
    await drag(number(95),number(90));
    await save(split.locator('.gutter[aria-label="Reopen selection"]'));
    assert.equal(openReview().text('split.txt'),original.join(''));
    const deleted = split.locator('[data-column-number="83"][data-line-type="change-deletion"]');
    await deleted.click({position:{x:30,y:8}});
    await save(page.locator('#lines'));
    assert.equal(openReview().text('split.txt'),original.toSpliced(82,1).join(''));
    await deleted.click({position:{x:30,y:8}});
    await save(page.locator('#lines'));
    assert.equal(openReview().text('split.txt'),original.join(''));
    await page.locator('#tracker').click();
    const open = name => page.locator(`#paths button[title="${name}"]`).click();
    await open(file);
    const delayed = Promise.withResolvers();
    await page.route('**/file?file=context.txt&mode=source',route=>delayed.resolve(route),{times:1});
    await page.locator('#diagrams').click();
    await sourceLink.click();
    const route = await delayed.promise;
    await page.locator('#tracker').click();
    await open('sub/z.bin');
    await route.continue();
    assert.ok(await page.locator('#detail').isHidden());
    await container('sub/z.bin').getByText(/Binary files/).first().waitFor();
    assert.equal(await page.locator('#diff').textContent(),'z.bin');
    await save(tick('sub/z.bin'));
    assert.ok(await tick('sub/z.bin').isChecked());
    assert.ok(await tick('sub/z.bin').evaluate(e=>e.closest('details').dataset.path==='Reviewed/sub'));
    await save(tick('sub/z.bin'));
    assert.ok(!await tick('sub/z.bin').isChecked());
    // Background panes render again after a resize, so watch every frame for new focusable controls.
    await page.evaluate(()=>{
      window.focusableBad = 0;
      requestAnimationFrame(function sample() {
        for (const pane of document.querySelectorAll('#code-host .code-pane:not(#code)')) {
          const roots = [pane,...Array.from(pane.querySelectorAll('diffs-container'),n=>n.shadowRoot).filter(Boolean)];
          window.focusableBad += roots.flatMap(root=>[...root.querySelectorAll('input,button,a,[tabindex]')])
            .filter(node=>node.tabIndex >= 0).length;
        }
        requestAnimationFrame(sample);
      });
    });
    await page.setViewportSize({width:430,height:580});
    await open('wide.txt');
    const long = container('wide.txt').locator('[data-line="1"]');
    await long.waitFor();
    await page.evaluate(() => {
      document.querySelector('#code diffs-container').__cachedToken = 'wide-v1';
    });
    await open('split.txt');
    await container('split.txt').locator('[data-line]').first().waitFor();
    const isolation = await page.evaluate(() => {
      const panes = [...document.querySelectorAll('#code-host .code-pane')];
      const active = document.getElementById('code');
      const inactive = panes.filter(p => p !== active);
      const rect = active.getBoundingClientRect();
      const hit = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
      return {
        inactiveCount: inactive.length,
        allAriaHidden: inactive.every(p => p.getAttribute('aria-hidden') === 'true'),
        focusableBad: window.focusableBad,
        hitInActive: active.contains(hit),
        inactiveScrollBefore: inactive.map(p => p.scrollTop)
      };
    });
    assert.ok(isolation.inactiveCount >= 1);
    assert.ok(isolation.allAriaHidden);
    assert.equal(isolation.focusableBad, 0);
    assert.ok(isolation.hitInActive);
    await page.mouse.move(200, 300);
    await page.mouse.wheel(0, 240);
    const inactiveScrollAfter = await page.evaluate(() => {
      const active = document.getElementById('code');
      return [...document.querySelectorAll('#code-host .code-pane')].filter(p => p !== active).map(p => p.scrollTop);
    });
    assert.deepEqual(inactiveScrollAfter, isolation.inactiveScrollBefore);
    await open('wide.txt');
    await long.waitFor();
    assert.equal(await page.evaluate(() => document.querySelector('#code diffs-container').__cachedToken), 'wide-v1');
    await page.evaluate(()=>document.fonts.ready);
    const wide = await long.evaluate(line=>{
      const scroller = line.closest('code');
      const metrics = document.createElement('canvas').getContext('2d');
      metrics.font = getComputedStyle(line).font;
      return {tail:line.textContent.slice(-4),fits:scroller.scrollWidth <= scroller.clientWidth,
        wrapped:line.clientHeight > parseFloat(getComputedStyle(line).lineHeight),
        mono:metrics.measureText('WW').width === metrics.measureText('ii').width};
    });
    assert.equal(wide.tail,'TAIL');
    assert.ok(wide.fits && wide.wrapped && wide.mono);
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth));
    assert.ok(await page.locator('#code [data-line]').count() < 3000);
    const other = openReview();
    other.set('sub/z.bin',other.head);
    await container('wide.txt').locator('.check').click();
    await page.locator('#status').filter({hasText:'without applying'}).waitFor();
    assert.equal(other.version,openReview().version);
    other.set('sub/z.bin',other.base);
    await page.locator('#refresh').click();
    // The old rows stay up until the refresh replaces them.
    await page.locator('#refresh:enabled').waitFor();
    await long.waitFor();
    assert.equal(await page.evaluate(() => document.querySelector('#code diffs-container').__cachedToken ?? null), null);

    // Sticky current-function opening row (Tree-sitter C++ .h)
    await page.setViewportSize({width:1050,height:500});
    await open('subsystem.h');
    await container('subsystem.h').locator('[data-line]').first().waitFor();
    // Initial jump centers on the change inside start_pq_chain, past opening line 4
    await page.locator('#fn-sticky').waitFor({state:'visible'});
    const stickyStart = await page.evaluate(() => ({
      text: document.querySelector('#fn-sticky .fn-text').textContent,
      line: document.querySelector('#fn-sticky .fn-line').textContent,
      pe: getComputedStyle(document.getElementById('fn-sticky')).pointerEvents
    }));
    assert.equal(stickyStart.text, 'void start_pq_chain(const CurrentServiceIdentity& current)');
    assert.equal(stickyStart.line, '4');
    assert.equal(stickyStart.pe, 'none');

    // The previous function's closing brace is behind the sticky row.
    const nextOpening = container('subsystem.h').locator('[data-line]').filter({hasText:'void process_pq_endorsement('});
    await page.locator('#code').evaluate(pane=>pane.scrollTop=pane.scrollHeight/2);
    await nextOpening.waitFor();
    await nextOpening.evaluate(row=>{
      const pane = document.getElementById('code');
      const header = row.getRootNode().querySelector('[data-diffs-header]');
      const height = row.getBoundingClientRect().height;
      pane.scrollTop += row.getBoundingClientRect().top-header.getBoundingClientRect().bottom-height-3;
    });
    await page.locator('#fn-sticky').waitFor({state:'hidden'});
    await page.locator('#code').evaluate(pane=>pane.scrollTop-=150);
    await page.locator('#fn-sticky').getByText(stickyStart.text,{exact:true}).waitFor();

    // Scroll to top where opening line is visible -> sticky row hides
    await page.evaluate(() => { document.getElementById('code').scrollTop = 0; });
    await page.locator('#fn-sticky').waitFor({state:'hidden'});

    // Scroll into multiline process_pq_endorsement (past its opening line and past start_pq_chain() call)
    await page.evaluate(() => {
      const pane = document.getElementById('code');
      pane.scrollTop = pane.scrollHeight - pane.clientHeight;
    });
    await page.locator('#fn-sticky').getByText('void process_pq_endorsement(', {exact:true}).waitFor();

    // Switch to plain-text file (hides) and back to cached subsystem.h (re-centers on first change in start_pq_chain)
    await open('wide.txt');
    await long.waitFor();
    await page.locator('#fn-sticky').waitFor({state:'hidden'});
    await open('subsystem.h');
    await page.locator('#fn-sticky').getByText(stickyStart.text, {exact:true}).waitFor();

    // Restore wide.txt & narrow viewport for remaining checks
    await page.setViewportSize({width:430,height:580});
    await open('wide.txt');
    await long.waitFor();
    await page.route('**/review?*',async route=>{
      await route.fetch();
      await route.abort();
    },{times:1});
    await container('wide.txt').locator('.check').click();
    await page.locator('#status').filter({hasText:'without retrying'}).waitFor();
    assert.ok(await tick('wide.txt').isChecked());
    const firstTick = container('wide.txt').locator('[data-column-number="1"][data-done]');
    await firstTick.waitFor();
    assert.ok(await firstTick.evaluate(cell=>{
      const tick = getComputedStyle(cell,'::before');
      const lineHeight = parseFloat(getComputedStyle(cell).lineHeight);
      return cell.clientHeight > lineHeight && parseFloat(tick.top)+parseFloat(tick.height) <= lineHeight;
    }));
    assert.equal(git('ls-files','--stage'),index);
    assert.deepEqual(errors,[]);
    await page.close();
    server.close();
    server = await start(cwd,'main');
    const response = await fetch(server.url+'review');
    const resumed = await response.json();
    assert.deepEqual(resumed.reviewed,[file,'wide.txt']);
    assert.deepEqual(resumed.remaining,[file,'split.txt','sub/z.bin','subsystem.h']);
    write(file,head+'another edit\n');
    const staleWrite = await fetch(server.url+`review?file=${file}&mode=remaining&scope=file`,
      {method:'PUT',headers:{'If-Match':response.headers.get('etag')}});
    assert.equal(staleWrite.status,412);
    assert.notEqual(marks(),head+'another edit\n');
    server.close();
    git('commit','-am','save local edits');
    server = await start(cwd,'HEAD');
    const clean = await browser.newPage();
    await clean.goto(server.url);
    await clean.locator('#status').filter({hasText:'No changes'}).waitFor();
    await clean.locator('#files').click();
    await clean.locator('#browser button[title="context.txt"]').click();
    await clean.locator('#detail [data-line="2"]').filter({hasText:'source context'}).waitFor();
    write('docs/read me.txt','one\ntwo\n');
    write('docs/extra.txt','extra\n');
    git('add','docs/extra.txt');
    await clean.reload();
    await clean.click('#tracker');
    const folder = clean.locator('#paths summary');
    await folder.waitFor();
    assert.equal(await folder.textContent(),'docs/+3/-1');
    const child = clean.locator('#paths .row').filter({hasText:'read me.txt'});
    assert.equal(await child.textContent(),'read me.txt+2/-1');
    assert.equal(await child.locator('.stats + input:last-child').count(),1);
    const folderCheck = folder.locator('input');
    assert.equal((await folderCheck.boundingBox()).x,(await child.locator('input').boundingBox()).x);
    await folderCheck.click();
    await clean.locator('[data-path="Reviewed/docs"] summary input:checked').waitFor();
    assert.equal(await clean.locator('#paths .row input:checked').count(),2);
    await folderCheck.click();
    await clean.locator('[data-path="Unreviewed/docs"] summary').waitFor();
    assert.equal(await clean.locator('#paths .row input:checked').count(),0);
    // Marks made while source is open appear when returning to the cached diff.
    await child.locator('button').click();
    const addedCell = clean.locator('#code [data-column-number="2"][data-line-type="change-addition"]');
    await addedCell.waitFor();
    await clean.click('#files');
    await clean.locator('#browser summary[title="docs"]').click();
    await clean.locator('#browser button[title="docs/read me.txt"]').click();
    await clean.locator('#detail [data-line="2"]').waitFor();
    await clean.click('#tracker');
    await folderCheck.click();
    await child.locator('button').click();
    await addedCell.and(clean.locator('[data-done]')).waitFor();
    await folderCheck.click();
    await clean.locator('[data-path="Unreviewed/docs"] summary').waitFor();
    if (process.env.REVIEW_RUNES_DIFF === 'difftastic') {
      write('indent.cpp','void f()\n{\n  stay();\n  go();\n}\n');
      git('add','indent.cpp');
      git('commit','-m','indent baseline','--','indent.cpp');
      write('indent.cpp','void f()\n{\n    stay();\n  next();\n}\n');
      await clean.reload();
      await clean.click('#tracker');
      await clean.click('#paths button[title="indent.cpp"]');
      const selector = clean.getByRole('combobox',{name:'Diff engine'});
      const line = clean.locator('#code [data-line="3"]:not([data-line-type="change-deletion"])');
      await line.filter({hasText:'stay();'}).waitFor();
      assert.equal(await selector.inputValue(),'difftastic');
      assert.equal(await line.textContent(),'    stay();');
      assert.equal(await line.getAttribute('data-line-type'),'context');
      const checkpoint = git('for-each-ref','refs/review-runes/');
      await selector.selectOption('git');
      await clean.locator('#code [data-line="3"][data-line-type="change-addition"]').waitFor();
      assert.equal(await clean.locator('#diff').textContent(),'indent.cpp');
      await selector.selectOption('difftastic');
      await clean.locator('#code [data-line="3"][data-line-type="context"]').waitFor();
      assert.equal(git('for-each-ref','refs/review-runes/'),checkpoint);

      // Switching engines waits for queued saves, which keep the engine they were made with.
      let release;
      const gate = new Promise(resolve=>{release = resolve});
      const statuses = [];
      clean.on('response',r=>{if (r.request().method() === 'PUT') statuses.push(r.status())});
      await clean.route('**/review?*',async route=>{
        await gate;
        await route.continue();
      });
      for (const type of ['deletion','addition']) {
        await clean.locator(`#code [data-column-number="4"][data-line-type="change-${type}"]`).click({position:{x:30,y:8}});
        await clean.locator('#lines').click();
      }
      await selector.selectOption('git');
      release();
      await clean.locator('#refresh:enabled').waitFor();
      assert.deepEqual(statuses,[200,200]);
      assert.ok(await clean.locator('#paths .check[data-file="indent.cpp"]').isChecked());
    }
  } finally {
    await browser?.close();
    server?.close();
    fs.rmSync(cwd,{recursive:true});
  }
}

check().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
