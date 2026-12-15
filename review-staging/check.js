const assert = require('node:assert/strict');
const fs = require('node:fs');
const {execFileSync} = require('node:child_process');
const cwd = process.env.HOME + '/CCF-9001';
const tree = () => execFileSync('git',['ls-files','--stage'],{cwd, maxBuffer:16000000,encoding:'utf8'});
const before = tree();
const tmp = fs.mkdtempSync('/tmp/review-test-');
const open = () => require('./review').review(cwd, tmp + '/index');
try {
  const r = open();
  assert.equal(r.files(r.head).length,28);
  const file = 'src/node/history.h';
  const initial = r.text(file);
  r.stageRange(file,r.head,34);
  assert.equal(r.text(file),initial.replace(/^((?:.*\n){33})/,'$1#include <mutex>\n'));
  r.stageRange(file,r.base,34);
  assert.equal(r.text(file),initial);
  r.stageRange(file,r.head,199,200);
  assert.equal(r.text(file).split('\n').length,initial.split('\n').length+2);
  const partial = r.text(file).replace(/^/, '// partial\n');
  r.set(file,r.head,partial);
  assert.equal(open().text(file),partial);
  assert(r.files(r.head).includes(file));
  assert.deepEqual(r.files(r.base),[file]);
  for (const f of r.allowed) r.set(f,r.head);
  assert.deepEqual(r.files(r.head),[]);
  for (const f of r.allowed) r.set(f,r.base);
  assert.deepEqual(r.files(r.base),[]);
  assert.equal(tree() === before,true);
} finally {
  fs.rmSync(tmp,{recursive:true});
}
