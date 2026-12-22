const assert = require('node:assert/strict');
const fs = require('node:fs');
const {execFileSync} = require('node:child_process');
const cwd = fs.mkdtempSync('/tmp/review-test-');
const git = (...args) => execFileSync('git',args,{cwd,encoding:'utf8',stdio:'pipe'});
const write = (file,text) => fs.writeFileSync(`${cwd}/${file}`,text);
const open = () => require('./review').review(cwd);
try {
  assert.equal(open(),undefined);
  git('init','-b','main');
  git('config','user.name','Review Test');
  git('config','user.email','review@example.invalid');
  git('config','commit.gpgsign','false');
  if (process.env.REVIEW_RUNES_DIFF === 'difftastic') {
    // Reduced #9019 rewrite: matching the shared braces and return splits the guard.
    write('guard.cpp',`void f()
{
  prepare();
  if (is_self_endorsement(endorsement))
  {
    process(value);
    return;
  }
}
`);
    write('example.cpp','void f() {\n  call();\n}\n');
    const cache = body => `void cache()
{
  if (ready)
  {
${body}
  }
}
`;
    const before = `    auto it = raw_store_sizes.find(seq);
    if (it != raw_store_sizes.end())
    {
      cache_size += it->second;
    }`;
    const after = `    // Count only entries owned by a request.
    // Update the size after the lookup.
    auto details = get_details(seq);
    if (details != nullptr)
    {
      update_store_raw_size(details, size);
    }`;
    write('cache.cpp',cache(before));
    write('indent.cpp','void f()\n{\n  stay();\n  f(x);\n  go();\n}\n');
    git('add','example.cpp','guard.cpp','cache.cpp','indent.cpp');
    git('commit','-m','before');
    write('cache.cpp',cache(after));
    write('indent.cpp','void f()\n{\n\tstay();\n  f( x );\n  next();\n}\n');
    write('guard.cpp',`void f()
{
  if (!endorsement.previous_version)
  {
    return;
  }
  next();
}
`);
    write('example.cpp','void f() {\n  if (ready) {\n    call();\n  }\n}');
    git('commit','-am','after');
    const r = require('./review').review(cwd,'HEAD~');
    const patch = r.fullPatch();
    // Aligned inner braces are changed; the enclosing block stays context.
    assert.deepEqual(r.changes('cache.cpp',r.head),[
      {oldIndex:4,newIndex:4,deletions:5,additions:7}
    ]);
    assert.ok(patch.includes(`   {\n-${before.replaceAll('\n','\n-')}\n+${after.replaceAll('\n','\n+')}\n   }\n`));
    assert.match(patch,/@@ -1,3 \+1,5 @@\n/);
    assert.ok(patch.includes('+  if (!endorsement.previous_version)\n+  {\n+    return;\n+  }\n'),
      'Expected the affine-gap fork to keep the new guard together');
    assert.deepEqual(r.changes('guard.cpp',r.head),[
      {oldIndex:2,newIndex:2,deletions:6,additions:5}
    ]);
    const env = {...process.env,GIT_INDEX_FILE:`${cwd}/temporary-index`};
    execFileSync('git',['read-tree',r.base],{cwd,env});
    execFileSync('git',['apply','--cached','-'],{cwd,env,input:patch});
    execFileSync('git',['diff','--cached','--exit-code',r.head],{cwd,env});
    r.stageRanges('example.cpp',r.head,{additions:{first:2,last:2}});
    assert.equal(r.text('example.cpp'),'void f() {\n  call();\n}\n  if (ready) {\n');

    const viewer = require('./review').review(cwd,'HEAD~',{worktree:true});
    const display = viewer.fullPatch();
    assert.ok(display.includes(`   {\n-${before.replaceAll('\n','\n-')}\n+${after.replaceAll('\n','\n+')}\n   }\n`));
    assert.ok(display.includes(' \tstay();\n-  f(x);\n-  go();\n+  f( x );\n+  next();\n'));
    assert.deepEqual(viewer.changes('indent.cpp',viewer.head),[
      {oldIndex:3,newIndex:3,deletions:2,additions:2}
    ]);
    viewer.stageRange('indent.cpp',viewer.head,4);
    assert.equal(viewer.text('indent.cpp'),viewer.source('indent.cpp'));
    viewer.stageRange('indent.cpp',viewer.base,4);
    assert.equal(viewer.text('indent.cpp'),viewer.text('indent.cpp',viewer.base));
  }
  write('a','original\n');
  write('b','original\n');
  git('add','a','b');
  git('commit','-m','base');
  const local = () => require('./review').review(cwd,'main',{worktree:true});
  write('a','staged\n');
  write('new','added\n');
  git('add','a','new');
  write('a','first\nsecond\noriginal\n');
  fs.unlinkSync(`${cwd}/b`);
  write('untracked','scratch\n');
  const staged = git('ls-files','--stage');
  const dirty = local();
  assert.deepEqual(dirty.files(dirty.head),['a','b','new']);
  assert.equal(dirty.source('a'),'first\nsecond\noriginal\n');
  dirty.stageRange('a',dirty.head,1,1);
  local().set('new',dirty.head);
  const saved = local();
  assert.equal(saved.text('a'),'first\noriginal\n');
  assert.equal(git('ls-files','--stage'),staged);
  write('a','first\nthird\noriginal\n');
  assert.throws(()=>saved.set('a',saved.head),{code:'STALE_REVIEW'});
  assert.equal(local().text('a'),'first\noriginal\n');
  git('switch','-c','local');
  const beforeCommit = local();
  beforeCommit.set('a',beforeCommit.head);
  local().set('new',beforeCommit.head);
  git('commit','-am','commit reviewed work');
  assert.deepEqual(local().files(local().head),['b']);
  git('switch','main');
  git('switch','-c','topic');
  write('a','one\ntwo\noriginal\n');
  write('b','changed\n');
  write('added','new\n');
  git('add','a','b','added');
  git('commit','-m','topic');
  fs.mkdirSync(`${cwd}/.vscode`);
  write('.vscode/review.json','{"base":"main"}');
  write('staged','local\n');
  git('add','staged');
  const before = git('ls-files','--stage');
  const r = open();
  const secondWindow = open();
  assert.deepEqual(r.files(r.head),['a','added','b']);
  r.stageRange('a',r.head,1,1);
  assert.throws(() => secondWindow.set('a',secondWindow.head), {code:'STALE_REVIEW'});
  const partial = r.version;
  assert.equal(open().version,partial);
  assert.equal(git('show',`${partial}:a`),'one\noriginal\n');
  r.set('b',r.head);
  r.set('added',r.head);
  r.stageRange('added',r.base,1,1,'deletions');
  assert.deepEqual(r.files(r.head),['a','added']);
  r.set('added',r.head);
  assert.notEqual(r.version,partial);
  assert.equal(git('rev-parse',`refs/review-runes/${r.id}`).trim(),r.version);
  git('merge-base','--is-ancestor',partial,r.version);
  assert.equal(open().text('a'),'one\noriginal\n');
  assert.equal(git('ls-files','--stage'),before);
  write('a','one\ntwo\noriginal\nthree\n');
  fs.unlinkSync(`${cwd}/added`);
  git('commit','-m','update','--','a','added');
  assert.throws(() => r.set('a',r.head),/Checkout changed/);
  const next = open();
  assert.equal(next.text('a'),'one\noriginal\n');
  assert.deepEqual(next.files(next.head),['a']);
  assert.deepEqual(next.files(next.base),['a','b']);
  git('switch','-c','other');
  const other = open();
  assert.deepEqual(other.files(other.base),[]);
  git('switch','topic');
  assert.equal(open().text('a'),'one\noriginal\n');
  next.stageRange('a',next.base,1);
  assert.equal(next.text('a'),'original\n');
  next.set('a',next.head);
  assert.deepEqual(next.files(next.head),[]);
  assert.equal(git('diff','--cached','--name-only'),'staged\n');
  git('restore','--staged','staged');
  git('switch','main');
  write('a','upstream\n');
  git('commit','-m','advance base','--','a');
  git('switch','topic');
  git('merge','-s','ours','--no-edit','main');
  git('add','staged');
  const merged = open();
  assert.deepEqual(merged.files(merged.head),['a']);
  assert.deepEqual(merged.files(merged.base),['b']);
  assert.equal(git('diff','--cached','--name-only'),'staged\n');
  git('restore','--staged','staged');
  git('switch','-c','refresh','main');
  write('a','first\nsecond\nupstream\n');
  git('commit','-m','two insertions','--','a');
  const mark = open();
  mark.stageRange('a',mark.head,1,1);
  write('a','second\nupstream\n');
  git('commit','-m','withdraw first','--','a');
  const withdrawn = open();
  assert.equal(withdrawn.text('a'),'first\nupstream\n');
  git('switch','main');
  write('a','upstream\nindependent\n');
  git('commit','-m','unrelated edit in same file','--','a');
  git('switch','refresh');
  assert.equal(open().version,withdrawn.version);
  git('rebase','main');
  const refreshed = open();
  assert.equal(refreshed.text('a'),'first\nupstream\nindependent\n');
  assert.equal(open().version,refreshed.version);
  assert.match(refreshed.patch('a',refreshed.head),/\n-first\n\+second\n upstream\n independent\n/);
  refreshed.stageRange('a',refreshed.head,1);
  assert.deepEqual(refreshed.files(refreshed.head),[]);
  git('switch','-c','legacy');
  const previous = open();
  const index = `${cwd}/.git/review-${previous.id}.index`;
  execFileSync('git',['read-tree',previous.head],{cwd,env:{...process.env,GIT_INDEX_FILE:index}});
  fs.writeFileSync(`${index}.json`,JSON.stringify({base:previous.base,head:previous.head}));
  const migrated = open();
  assert.deepEqual(migrated.files(migrated.head),[]);
  migrated.set('a',migrated.base);
  assert.deepEqual(open().files(migrated.head),['a']);
  git('switch','-c','rewritten');
  const original = open();
  original.set('a',original.head);
  write('a','replacement\nupstream\nindependent\n');
  git('commit','--amend','-m','replace tip','--','a');
  const rewritten = open();
  assert.equal(rewritten.base,original.base);
  assert.deepEqual(rewritten.files(rewritten.base),[]);
  assert.deepEqual(rewritten.files(rewritten.head),['a']);
  assert.equal(open().version,rewritten.version);
  assert.equal(git('show',`${original.version}:a`),original.text('a',original.head));
  fs.unlinkSync(`${cwd}/.vscode/review.json`);
  assert.equal(open(),undefined);
} finally {
  fs.rmSync(cwd,{recursive:true});
}
