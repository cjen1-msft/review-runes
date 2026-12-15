const {execFileSync} = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const {createHash} = require('node:crypto');

function run(cwd, args, env = process.env, input) {
  return execFileSync('git', args, {cwd, env, input, encoding:'utf8', stdio:'pipe', maxBuffer:16*1024*1024});
}

exports.review = function review(cwd) {
  const config = path.join(cwd,'.vscode','review.json');
  if (!fs.existsSync(config)) return;
  const ref = JSON.parse(fs.readFileSync(config,'utf8'))?.base;
  if (typeof ref !== 'string' || !ref.trim()) throw Error('Expected a Git ref in "base".');
  if (run(cwd,['rev-parse','--show-prefix']).trimEnd())
    throw Error('Open the Git worktree root as the first workspace folder.');
  const head = run(cwd,['rev-parse','--verify','HEAD^{commit}']).trim();
  const tip = run(cwd,['rev-parse','--verify','--end-of-options',`${ref}^{commit}`]).trim();
  const base = run(cwd,['merge-base',tip,head]).trim();
  const gitDir = run(cwd,['rev-parse','--absolute-git-dir']).trimEnd();
  const branch = run(cwd,['branch','--show-current']).trimEnd() || head;
  const id = createHash('sha256').update(JSON.stringify([branch,ref])).digest('hex');
  const index = path.join(gitDir, `review-${id}.index`);
  const metadata = `${index}.json`;
  const env = {...process.env, GIT_INDEX_FILE:index, GIT_LITERAL_PATHSPECS:'1'};
  function git(args, input) {
    return run(cwd,args,env,input);
  }
  const allowed = new Set(git(['diff','--no-renames','--name-only','-z',base,head,'--']).split('\0').filter(Boolean));
  const files = rev => git(['diff','--no-renames','--cached','--name-only','-z',rev,'--']).split('\0').filter(Boolean);
  const previous = fs.existsSync(metadata) && JSON.parse(fs.readFileSync(metadata,'utf8'));
  if (!previous || !fs.existsSync(index)) {
    git(['read-tree', base]);
  } else if (previous.head !== head || previous.base !== base) {
    // Only carry reviewed content where the comparison still has the same starting point.
    const changedBase = new Set(previous.base === base ? [] :
      git(['diff','--no-renames','--name-only','-z',previous.base,base,'--']).split('\0'));
    const reset = files(base).filter(file => !allowed.has(file) || changedBase.has(file));
    if (reset.length) git(['restore','--staged',`--source=${base}`,'--pathspec-from-file=-','--pathspec-file-nul'],
      reset.join('\0')+'\0');
  }
  if (!previous || previous.head !== head || previous.base !== base) {
    const temp = `${metadata}.${process.pid}`;
    fs.writeFileSync(temp,JSON.stringify({branch,ref,base,head}));
    fs.renameSync(temp,metadata);
  }
  function text(file, rev = '') {
    if (!allowed.has(file)) throw Error('File is outside this review.');
    const entry = rev ? git(['ls-tree',rev,'--',file]) : git(['ls-files','--stage','--',file]);
    return entry ? git(['show',`${rev}:${file}`]) : '';
  }
  function set(file, rev, value) {
    if (git(['rev-parse','HEAD']).trim() !== head ||
        (git(['branch','--show-current']).trimEnd() || head) !== branch)
      throw Error('Checkout changed. Reopen the review diff.');
    const target = text(file, rev);
    if (value === undefined || value === target) {
      git(['restore','--staged',`--source=${rev}`,'--',file]);
    } else {
      const oid = git(['hash-object','-w','--stdin'],value).trim();
      const entry = git(['ls-files','--stage','--',file]) || git(['ls-tree',rev,'--',file]);
      git(['update-index','--add','--cacheinfo',entry.split(' ')[0],oid,file]);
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
  return {files, text, set, stageRange, base, head, allowed, ref, id};
};
