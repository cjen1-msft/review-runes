function fileRow(file,open,checkbox) {
  const row = document.createElement('div');
  row.className = 'row';
  const button = document.createElement('button');
  button.title = file;
  button.textContent = file.split('/').pop();
  button.onclick = () => open(file);
  if (checkbox) row.append(checkbox(file));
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
    summary.textContent = name;
    node.append(summary);
    node.ontoggle = async () => {
      if (!node.open) return;
      node.ontoggle = null;
      try {
        browse(node,await load(file),load,open,file);
      } catch (error) {
        summary.textContent = `${name}: ${error.message}`;
      }
    };
    parent.append(node);
  }
}

export function listFiles(list,state,open,checkbox) {
  const folded = new Set([...list.querySelectorAll('details:not([open])')].map(d=>d.dataset.path));
  const remaining = new Set(state.remaining);
  const done = state.reviewed.filter(file=>!remaining.has(file));
  const scroll = list.scrollTop;
  list.replaceChildren();
  for (const [label,files] of [['Unreviewed',state.remaining],['Reviewed',done]]) {
    const heading = document.createElement('h2');
    heading.textContent = `${label} (${files.length})`;
    list.append(heading);
    const folders = new Map();
    for (const file of files) {
      const path = file.split('/');
      path.pop();
      let parent = list;
      let key = label;
      for (const dir of path) {
        key += '/'+dir;
        if (!folders.has(key)) {
          const folder = document.createElement('details');
          const summary = document.createElement('summary');
          summary.textContent = dir;
          folder.dataset.path = key;
          folder.open = !folded.has(key);
          folder.append(summary);
          parent.append(folder);
          folders.set(key,folder);
        }
        parent = folders.get(key);
      }
      parent.append(fileRow(file,open,checkbox));
    }
  }
  list.scrollTop = scroll;
}
