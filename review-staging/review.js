const {execFileSync} = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const base = '18f5d258aed3e19df92ed69d9f02da147726de1b';
const head = 'f19041139011e717374044f8b2f6be449c2ebe8e';

exports.review = function review(cwd, testIndex) {
  const gitDir = execFileSync('git', ['rev-parse', '--absolute-git-dir'], {cwd, encoding:'utf8'}).trim();
  const index = testIndex || path.join(gitDir, 'review-9001.index');
  const env = {...process.env, GIT_INDEX_FILE:index};
  function git(args, input) {
    return execFileSync('git', args, {cwd, env, input, encoding:'utf8'});
  }
  if (git(['rev-parse', 'HEAD']).trim() !== head) throw Error('Expected #9001 at f1904113');
  if (!fs.existsSync(index)) git(['read-tree', base]);
  const files = rev => git(['diff','--cached','--name-only','-z',rev,'--']).split('\0').filter(Boolean);
  const allowed = new Set(git(['diff','--name-only','-z',base,head]).split('\0').filter(Boolean));
  function text(file, rev = '') {
    if (!allowed.has(file)) throw Error('Not a #9001 file');
    const entry = rev ? git(['ls-tree',rev,'--',file]) : git(['ls-files','--stage','--',file]);
    return entry ? git(['show',`${rev}:${file}`]) : '';
  }
  function set(file, rev, value) {
    const target = text(file, rev);
    if (value === undefined || value === target) {
      git(['restore','--staged',`--source=${rev}`,'--',file]);
    } else {
      const oid = git(['hash-object','-w','--stdin'],value).trim();
      git(['update-index','--add','--cacheinfo','100644',oid,file]);
    }
  }
  function stageRange(file, rev, first, last) {
    const original = text(file);
    const lines = original.split(/(?<=\n)/);
    const desired = text(file,rev).split(/(?<=\n)/);
    const diff = git(['diff','--cached','-R','-U0','--no-color',rev,'--',file]);
    const hunks = [...diff.matchAll(/^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/gm)];
    for (const [,a,n='1',b,m='1'] of hunks.reverse()) {
      const start = +b + (+m ? 0 : 1);
      if (start > (last ?? first) || start + Math.max(1,+m) <= first) continue;
      const from = last ? Math.max(first-start,0) : 0;
      const to = last ? Math.min(last-start+1,+m) : +m;
      if (+n && (from || to < +m)) throw Error('Select the entire replacement or use a single cursor.');
      lines.splice(+a - (+n ? 1 : 0),+n,...desired.slice(start-1+from,start-1+to));
    }
    const result = lines.join('');
    if (result === original) throw Error('Place the cursor on a change or immediately below a deletion.');
    set(file,rev,result);
  }
  return {files, text, set, stageRange, base, head, allowed};
};
