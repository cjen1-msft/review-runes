function fileRow(file,open) {
  const row = document.createElement('div');
  row.className = 'row';
  const button = document.createElement('button');
  button.title = file;
  const name = document.createElement('span');
  name.textContent = file.split('/').pop();
  button.append(name);
  button.onclick = () => open(file);
  row.append(button);
  return row;
}

export function browse(parent,entries,load,open,path='') {
  for (const {name,folder} of entries.sort((a,b)=>b.folder-a.folder)) {
    const file = path ? `${path}/${name}` : name;
    if (!folder) {
      parent.append(fileRow(file,open));
      continue;
    }
    const node = document.createElement('details');
    const summary = document.createElement('summary');
    const label = document.createElement('span');
    label.textContent = name;
    summary.append(label);
    summary.title = file;
    node.append(summary);
    node.ontoggle = async () => {
      if (!node.open) return;
      node.ontoggle = null;
      try {
        browse(node,await load(file),load,open,file);
      } catch (error) {
        label.textContent = summary.title = `${name}: ${error.message}`;
      }
    };
    parent.append(node);
  }
}

function stats({additions,deletions}) {
  const counts = document.createElement('span');
  counts.className = 'stats';
  const plus = document.createElement('span');
  const minus = document.createElement('span');
  plus.textContent = `+${additions}`;
  minus.textContent = `-${deletions}`;
  counts.append(plus,'/',minus);
  return counts;
}

export function listFiles(list,state,open,checkbox,diffs,mark) {
  const folded = new Set([...list.querySelectorAll('details:not([open])')].map(d=>d.dataset.path));
  const remaining = new Set(state.remaining);
  const reviewed = new Set(state.reviewed);
  const done = state.reviewed.filter(file=>!remaining.has(file));
  const scroll = list.scrollTop;
  list.replaceChildren();
  for (const [label,files] of [['Unreviewed',state.remaining],['Reviewed',done]]) {
    const heading = document.createElement('h2');
    heading.textContent = `${label} (${files.length})`;
    list.append(heading);
    const folders = new Map();
    for (const file of files) {
      const totals = {additions:0,deletions:0};
      for (const block of diffs.get(file).blocks) {
        totals.additions += block.additions;
        totals.deletions += block.deletions;
      }
      const path = file.split('/');
      path.pop();
      let parent = list;
      let key = '';
      for (const dir of path) {
        key = key ? key+'/'+dir : dir;
        if (!folders.has(key)) {
          const folder = document.createElement('details');
          const summary = document.createElement('summary');
          const name = document.createElement('span');
          name.textContent = dir+'/';
          summary.append(name);
          summary.title = key;
          folder.dataset.path = label+'/'+key;
          folder.open = !folded.has(folder.dataset.path);
          folder.append(summary);
          parent.append(folder);
          folders.set(key,{folder,summary,additions:0,deletions:0,partial:false});
        }
        const entry = folders.get(key);
        entry.additions += totals.additions;
        entry.deletions += totals.deletions;
        entry.partial ||= reviewed.has(file) && remaining.has(file);
        parent = entry.folder;
      }
      const row = fileRow(file,open);
      row.append(stats(totals),checkbox(file));
      parent.append(row);
    }
    for (const [path,entry] of folders) {
      const input = document.createElement('input');
      input.type = 'checkbox';
      input.className = 'check';
      const checked = files === done;
      input.checked = checked;
      input.indeterminate = entry.partial;
      input.title = `${checked ? 'Reopen' : 'Review'} files shown under ${path}/`;
      input.setAttribute('aria-label',input.title);
      input.onchange = () => {
        input.checked = checked;
        input.indeterminate = entry.partial;
        mark(path,{mode:checked ? 'reviewed' : 'remaining',scope:'folder'});
      };
      entry.summary.append(stats(entry),input);
    }
  }
  list.scrollTop = scroll;
}
