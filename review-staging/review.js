const {execFileSync} = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const {createHash, randomUUID} = require('node:crypto');

function run(cwd, args, env = process.env, input) {
  return execFileSync('git', args, {cwd, env, input, encoding:'utf8', stdio:'pipe', maxBuffer:16*1024*1024});
}

exports.review = function review(cwd, ref, {
  worktree=false, engine=process.env.REVIEW_RUNES_DIFF === 'difftastic' ? 'difftastic' : 'git'
} = {}) {
  if (!['git','difftastic'].includes(engine)) throw Error('Unknown diff engine.');
  if (ref === undefined) {
    const config = path.join(cwd,'.vscode','review.json');
    if (!fs.existsSync(config)) return;
    ref = JSON.parse(fs.readFileSync(config,'utf8'))?.base;
  }
  if (typeof ref !== 'string' || !ref.trim()) throw Error('Expected a Git ref in "base".');
  const [prefix,gitDir,userIndex,tip,symbolic] = run(cwd,['rev-parse','--show-prefix','--absolute-git-dir',
    '--path-format=absolute','--git-path','index','HEAD^{commit}','--symbolic-full-name','HEAD']).split('\n');
  if (prefix) throw Error('Open the Git worktree root as the first workspace folder.');
  const mergeBase = () => run(cwd,['merge-base','--end-of-options',ref,tip]).trim();
  const base = mergeBase();
  const branch = symbolic === 'HEAD' ? tip : symbolic.replace(/^refs\/heads\//,'');
  const id = createHash('sha256').update(JSON.stringify([branch,ref])).digest('hex');
  const reviewRef = `refs/review-runes/${id}`;
  const env = {...process.env, GIT_LITERAL_PATHSPECS:'1'};
  function git(args, input) {
    return run(cwd,args,env,input);
  }
  // The ref is the only shared mutable state. Each writer builds its own tree.
  function editTree(tree, edit) {
    const index = path.join(gitDir,`review-${randomUUID()}.index`);
    const indexed = (args,input) => run(cwd,args,{...env,GIT_INDEX_FILE:index},input);
    try {
      if (tree) indexed(['read-tree',tree]);
      else {
        // Git rechecks files as new as the index, so a same-size edit just after staging is seen.
        const {atime,mtime} = fs.statSync(userIndex);
        fs.copyFileSync(userIndex,index);
        fs.utimesSync(index,atime,mtime);
      }
      edit(indexed);
      return indexed(['write-tree']).trim();
    } finally {
      fs.rmSync(index,{force:true});
    }
  }

  // Snapshot tracked files, including staged additions, without touching the user's index.
  const target = () => worktree ? editTree(null,indexed=>{
    if (indexed(['ls-files','--unmerged'])) throw Error('Resolve merge conflicts before reviewing.');
    indexed(['add','-u']);
  }) : tip;
  const head = target();
  function readRef() {
    // When tip == base, Git deduplicates the parents. Older saves lack the trailer.
    const [info,recordedTip] = git(['for-each-ref',
      '--format=%(objectname) %(parent)%00%(trailers:key=Review-Head,valueonly)',reviewRef]).trim().split('\0');
    const [oid,from,parent] = info.split(' ');
    return [oid,from,recordedTip || parent];
  }
  let [checkpoint,previousBase,previousHead] = readRef();
  const stale = () => Object.assign(Error('Checkout changed or review updated. Reopen the review diff.'),{code:'STALE_REVIEW'});
  function save(tree, from = base) {
    // First parent records the merge base. Pin the head and earlier marks against GC.
    const parents = new Set([from,tip,checkpoint].filter(Boolean));
    const next = git(['-c','user.name=Review Runes','-c','user.email=review@localhost',
      'commit-tree','--no-gpg-sign',tree,...[...parents].flatMap(p=>['-p',p]),
      '-m',`Review ${branch} against ${ref}`,'-m',`Review-Head: ${tip}`]).trim();
    if ((git(['branch','--show-current']).trimEnd() || tip) !== branch || mergeBase() !== base || target() !== head)
      throw stale();
    try {
      git(['update-ref','--stdin'], `verify HEAD ${tip}\noption no-deref\n` +
        `update ${reviewRef} ${next} ${checkpoint || '0'.repeat(head.length)}\n`);
    } catch (error) {
      if (readRef()[0] !== checkpoint || git(['rev-parse','HEAD']).trim() !== tip) throw stale();
      throw error;
    }
    checkpoint = next;
  }

  const legacy = path.join(gitDir,`review-${id}.index`);
  if (!checkpoint && fs.existsSync(legacy)) {
    previousBase = JSON.parse(fs.readFileSync(`${legacy}.json`,'utf8')).base;
    save(run(cwd,['write-tree'],{...env,GIT_INDEX_FILE:legacy}).trim(),previousBase);
  }
  const lists = new Map();
  const changed = (a,b) => {
    const key = [a,b].sort().join();
    if (!lists.has(key))
      lists.set(key,git(['diff','--no-renames','--name-only','-z',a,b,'--']).split('\0').filter(Boolean));
    return [...lists.get(key)];
  };
  const allowed = new Set(changed(base,head));
  const files = rev => changed(checkpoint || base,rev);
  if (checkpoint) {
    let tree = checkpoint;
    const conflicts = new Set();
    if (previousBase !== base) {
      // Move reviewed changes onto the new base, never merge in unreviewed HEAD.
      const merge = ['merge-tree','--write-tree','--name-only','--no-messages','-z',
        `--merge-base=${previousBase}`,checkpoint,base];
      try {
        tree = git(merge).split('\0')[0].trim();
      } catch (error) {
        if (error.status !== 1) throw error;
        const [merged,...paths] = error.stdout.split('\0').filter(Boolean);
        if (!paths.length) throw error;
        tree = merged;
        for (const file of paths) conflicts.add(file);
      }
    } else if (previousHead && previousHead !== tip) {
      // Same base but rewritten history: start empty, preserving the old tree as a parent.
      try {
        git(['merge-base','--is-ancestor',previousHead,tip]);
      } catch (error) {
        if (error.status !== 1) throw error;
        tree = git(['rev-parse',`${base}^{tree}`]).trim();
      }
    }
    const reset = changed(base,tree).filter(file => !allowed.has(file) || conflicts.has(file));
    if (reset.length) tree = editTree(tree,indexed => indexed(
      ['restore','--staged',`--source=${base}`,'--pathspec-from-file=-','--pathspec-file-nul'],
      reset.join('\0')+'\0'));
    if (tree !== checkpoint) save(tree);
  }

  function diff(from,rev,context,...paths) {
    if (engine === 'difftastic')
      return execFileSync('python3',[path.join(__dirname,'difft-patch.py'),from,rev,String(context),...paths],
        {cwd,env:{...env,REVIEW_RUNES_VIEWER:worktree ? '1' : '0'},encoding:'utf8',stdio:'pipe',maxBuffer:16*1024*1024});
    return git(['diff','--no-color','--no-renames','--no-textconv','--no-ext-diff','--inter-hunk-context=0',
      '--src-prefix=a/','--dst-prefix=b/',`-U${context}`,from,rev,'--',...paths]);
  }
  const fullPatch = () => diff(base,head,3);
  function patch(file, rev, context = 3, from = checkpoint || base) {
    if (!allowed.has(file)) throw Error('File is outside this review.');
    return diff(from,rev,context,file);
  }
  function changes(file,rev,from) {
    const headers = patch(file,rev,0,from).matchAll(/^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/gm);
    return Array.from(headers,([,a,n='1',b,m='1'])=>({
      oldIndex:+a - (+n ? 1 : 0), newIndex:+b - (+m ? 1 : 0), deletions:+n, additions:+m
    }));
  }
  const source = file => git(['cat-file','blob',`${head}:${file}`]);
  function directory(folder) {
    const entries = git(['ls-tree','-z','--format=%(objecttype) %(path)',`${head}:${folder}`]);
    return entries.split('\0').filter(row=>row.startsWith('tree ') || row.startsWith('blob '))
      .map(row=>({name:row.slice(5),folder:row.startsWith('tree ')}));
  }
  function text(file, rev = checkpoint || base) {
    if (!allowed.has(file)) throw Error('File is outside this review.');
    const entry = git(['ls-tree',rev,'--',file]);
    return entry ? git(['show',`${rev}:${file}`]) : '';
  }
  function setFiles(paths,rev) {
    if (!paths.length || paths.some(file=>!allowed.has(file)) || (rev !== head && rev !== base))
      throw Error('Outside this review.');
    save(editTree(checkpoint || base,indexed=>indexed(
      ['restore','--staged',`--source=${rev}`,'--pathspec-from-file=-','--pathspec-file-nul'],
      paths.join('\0')+'\0')));
  }
  function set(file, rev, value) {
    if (!allowed.has(file) || (rev !== head && rev !== base)) throw Error('Outside this review.');
    if (value === undefined || value === text(file,rev)) return setFiles([file],rev);
    const tree = editTree(checkpoint || base,indexed => {
      const oid = git(['hash-object','-w','--stdin'],value).trim();
      const entry = indexed(['ls-files','--stage','--',file]) || git(['ls-tree',rev,'--',file]);
      indexed(['update-index','--add','--cacheinfo',entry.split(' ')[0],oid,file]);
    });
    save(tree);
  }
  function stageRange(file, rev, first, last, side) {
    return stageRanges(file,rev,{[side || 'inline']:{first,last}},{wholeReplacement:true});
  }
  function stageRanges(file, rev, ranges, {wholeReplacement=false,edits=changes(file,rev)} = {}) {
    const original = text(file);
    const lines = original.split(/(?<=\n)/);
    const desired = text(file,rev).split(/(?<=\n)/);
    // Carry hidden indentation with the visible review, including on reopen.
    // Only gaps between aligned edits are context.
    if (worktree && engine === 'difftastic') {
      let i = 0, j = 0;
      for (const edit of [...edits,{oldIndex:lines.length,newIndex:desired.length,deletions:0,additions:0}]) {
        while (i < edit.oldIndex && j < edit.newIndex) {
          if (lines[i] !== desired[j] && lines[i].replace(/^[ \t]+/,'') === desired[j].replace(/^[ \t]+/,''))
            lines[i] = desired[j];
          i++;
          j++;
        }
        i = edit.oldIndex+edit.deletions;
        j = edit.newIndex+edit.additions;
      }
    }
    const unchanged = lines.join('');
    for (const {oldIndex,newIndex,deletions:n,additions:m} of edits.toReversed()) {
      if (!wholeReplacement) {
        const remove = ranges.deletions, add = ranges.additions;
        const from = remove ? Math.max(0,remove.first-1-oldIndex) : 0;
        const to = remove ? Math.min(n,remove.last-oldIndex) : 0;
        const start = add ? Math.max(newIndex,add.first-1) : 0;
        const end = add ? Math.min(newIndex+m,add.last) : 0;
        // The checkpoint stores unreviewed base rows before reviewed HEAD rows.
        if (to > from) lines.splice(oldIndex+from,to-from);
        if (end > start) {
          const retained = n-Math.max(0,to-from);
          lines.splice(oldIndex+(rev === head ? retained : 0),0,...desired.slice(start,end));
        }
        continue;
      }
      const removed = ranges.deletions;
      const oldSide = n && removed && oldIndex < (removed.last ?? removed.first) &&
        oldIndex+n >= removed.first;
      const range = oldSide ? ranges.deletions : ranges.additions ?? ranges.inline;
      if (!range) continue;
      const {first,last} = range;
      const start = (oldSide ? oldIndex : newIndex) + 1;
      const count = oldSide ? n : m;
      // An inline editor anchors a deletion below it; Pierre supplies the actual side.
      if (!count && !ranges.inline) continue;
      if (start > (last ?? first) || start + Math.max(1,count) <= first) continue;
      const from = last ? Math.max(first-start,0) : 0;
      const to = last ? Math.min(last-start+1,count) : count;
      if (n && m && (from || to < count)) throw Error('Select the entire replacement or mark the change.');
      if (oldSide)
        lines.splice(oldIndex+from,to-from,...desired.slice(newIndex,newIndex+m));
      else
        lines.splice(oldIndex,n,...desired.slice(newIndex+from,newIndex+to));
    }
    const result = lines.join('');
    if (result === unchanged) throw Error('Place the cursor on a change or immediately below a deletion.');
    set(file,rev,result);
  }
  return {files, text, source, directory, patch, fullPatch, changes, set, setFiles, stageRange, stageRanges, base, head, tip, allowed, ref, id, engine,
    get version() {return checkpoint || base;}};
};
