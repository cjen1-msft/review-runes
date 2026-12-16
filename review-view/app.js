import {CodeView,hydratePartialDiff,parsePatchFiles} from '@pierre/diffs';
import {blocks,project,actionFor,selectionFor} from './changes.mjs';
import {listFiles} from './tree.js';

const el = id => document.getElementById(id);
const map = document.querySelector('iframe');
const compact = matchMedia('(max-width:720px)');
const parse = patch => parsePatchFiles(patch,{disableLineMatching:true,throwOnError:true}).flatMap(p=>p.files);
const files = new Map();
let state, maps, pending, anchor, busy = false;
const mode = () => el('mode').value;
const current = () => mode() === 'full' ? branch : detail;
const verb = mode => mode === 'remaining' ? 'Review' : 'Reopen';

function notice(text = '',error = false) {
  el('status').textContent = text;
  el('status').toggleAttribute('data-error',error);
}

async function request(route,options) {
  const response = await fetch(route,options);
  const value = await response.json();
  if (!response.ok) throw Object.assign(Error(value.error),{status:response.status});
  if (response.headers.has('ETag')) value.etag = response.headers.get('ETag');
  return value;
}

const read = (route,signal) => request(route,{signal,headers:{'If-Match':state.etag}});
const context = (file,view,signal) => read(`file?${new URLSearchParams({file,mode:view})}&context`,signal);

function browse(open) {
  el('sidebar').hidden = !open;
  el('browse').setAttribute('aria-expanded',String(open));
}
el('browse').onclick = () => browse(el('sidebar').hidden);
function sidebar(diagrams) {
  map.hidden = !diagrams;
  el('paths').hidden = diagrams;
  el('diagrams').setAttribute('aria-pressed',String(diagrams));
  el('files').setAttribute('aria-pressed',String(!diagrams));
}
el('files').onclick = () => sidebar(false);
el('diagrams').onclick = () => sidebar(true);
let layout;
function sendMaps() {
  map.contentWindow.postMessage({views:maps},'*');
}
window.addEventListener('message',({source,data}) => {
  if (source !== map.contentWindow) return;
  if (data === 'ready') return sendMaps();
  if (data?.layout) {
    const {index,width,folded,request} = data.layout;
    const dot = maps[index]?.dot;
    if (dot == null) return;
    if (!layout) {
      layout = new Worker('dot.js',{type:'module'});
      layout.onmessage = ({data}) => map.contentWindow.postMessage({graph:data},'*');
      layout.onerror = () => {
        layout.terminate();
        layout = undefined;
        map.contentWindow.postMessage({error:'Could not load Graphviz.'},'*');
      };
    }
    layout.postMessage({dot,width,folded,request});
    return;
  }
  const target = data?.target;
  if (!target || !['source','review'].includes(target.open) || !Number.isSafeInteger(target.line) ||
      target.line < 1 || typeof target.file !== 'string') return notice('Invalid diagram link.',true);
  show(target.file,target.open === 'source' ? 'source' : 'full',target.line);
});

function syncCheck(input) {
  const file = input.dataset.file;
  input.checked = !state.remaining.includes(file);
  input.indeterminate = !input.checked && state.reviewed.includes(file);
  input.title = `${input.checked ? 'Reopen' : 'Review'} whole file: ${file}`;
  input.setAttribute('aria-label',input.title);
}

function checkbox(file) {
  const input = document.createElement('input');
  input.type = 'checkbox';
  input.className = 'check';
  input.dataset.file = file;
  syncCheck(input);
  input.onchange = () => {
    const view = input.checked ? 'remaining' : 'reviewed';
    syncCheck(input);
    mark(file,{mode:view,scope:'file'});
  };
  return input;
}

function setPath(file) {
  el('path').textContent = el('path').title = file;
  for (const button of el('paths').querySelectorAll('button')) {
    if (button.title === file) button.setAttribute('aria-current','page');
    else button.removeAttribute('aria-current');
  }
}

function updateList() {
  const left = state.remaining.length;
  el('count').textContent = `${left} file${left === 1 ? '' : 's'} left`;
  listFiles(el('paths'),state,file=>show(file),checkbox);
  setPath(el('path').title);
  for (const input of el('code').querySelectorAll('.check')) syncCheck(input);
}

function progress(file,partial) {
  const entry = files.get(file);
  const remaining = state.remaining.includes(file);
  if (partial) entry.parts = project(entry.blocks,partial);
  else entry.parts = entry.blocks.map(block=>remaining ? {...block,mode:'remaining'} : {
    ...block,mode:'reviewed',edit:{oldIndex:block.newIndex,newIndex:block.oldIndex,
      additions:block.deletions,deletions:block.additions}
  });
}

function selected() {
  const selection = current().getSelectedLines();
  if (!selection || busy) return;
  return selectionFor(parts(selection.id),selection.range);
}

function parts(file) {
  if (mode() === 'full') return files.get(file)?.parts;
  return detail.getItem(file)?.parts;
}

function updateActions() {
  const action = selected();
  const block = action?.change;
  const replacement = block?.additions && block.deletions;
  const label = verb(action?.mode);
  el('change').hidden = !action || (!replacement && action.last-action.first+1 === block[action.side]);
  if (action) el('change').textContent = `${label} change (-${block.deletions} +${block.additions})`;
  el('lines').hidden = !action || !!replacement;
  el('lines').textContent = `${label} ${action?.first === action?.last ? 'line' : 'selection'}`;
  el('hint').textContent = busy ? 'Saving...' : mode() === 'source' ? 'Source at HEAD' : replacement
    ? 'Replacements include both sides.' : 'Hover a change. Click or drag line numbers to select lines.';
}

function gutter(getLine,{item}) {
  if (!item.fileDiff) return;
  const button = document.createElement('button');
  button.className = 'gutter';
  button.onpointerdown = event => event.stopPropagation();
  button.onclick = event => {
    event.stopPropagation();
    const action = gutterAction(item.id,getLine());
    if (action) apply(item.id,action,action.scope);
  };
  return button;
}

function gutterAction(file,line) {
  if (busy) return;
  const selection = current().getSelectedLines();
  if (selection?.id === file) {
    const action = selected();
    if (action) return {...action,scope:action.change.deletions && action.change.additions ? 'change' : 'lines'};
    return;
  }
  if (!line) return;
  const action = actionFor(parts(file),{start:line.lineNumber,end:line.lineNumber,side:line.side});
  if (action) return {...action,scope:'change'};
}

function syncGutter({item,instance,element}) {
  const button = element?.querySelector('.gutter');
  if (!button) return;
  const action = gutterAction(item.id,instance.getHoveredLine());
  button.hidden = !action;
  if (!action) return;
  button.classList.toggle('reopen',action.mode === 'reviewed');
  button.textContent = action.mode === 'reviewed' ? '↶' : '✓';
  const count = action.change.additions + action.change.deletions;
  button.title = `${verb(action.mode)} ${action.scope === 'lines' ? 'selection' : count === 1 ? 'line' : `change (${count} lines)`}`;
  button.setAttribute('aria-label',button.title);
}

// Only decorate Pierre's mounted gutter cells. No changes to its row geometry.
function decorate({element,item,instance}) {
  const spans = parts(item.id);
  const root = element.shadowRoot;
  if (!root) return;
  for (const cell of root.querySelectorAll('[data-column-number],[data-line]')) {
    const target = cell.dataset.columnNumber ?? cell.dataset.line;
    const side = cell.dataset.lineType === 'change-deletion' ? 'deletions' : 'additions';
    cell.toggleAttribute('data-linked',anchor?.file === item.id && anchor.line === Number(target) && side === 'additions');
    if (!cell.hasAttribute('data-column-number')) continue;
    const n = Number(cell.dataset.columnNumber);
    const type = cell.dataset.lineType;
    const action = type?.startsWith('change-') && actionFor(spans,{start:n,end:n,side});
    cell.toggleAttribute('data-done',action?.mode === 'reviewed');
  }
  syncGutter({element,item,instance});
}

function repaint() {
  for (const rendered of current().getRenderedItems()) decorate(rendered);
  updateActions();
}

function viewer(id) {
  const code = new CodeView({
    diffStyle:'unified',diffIndicators:'classic',overflow:'scroll',stickyHeaders:true,
    disableFileHeader:id === 'detail',enableLineSelection:true,hunkSeparators:'line-info',
    expansionLineCount:12,lineDiffType:'none',tokenizeMaxLineLength:0,
    parseDiffOptions:{disableLineMatching:true},
    loadDiffFiles:diff=>context(diff.name,id === 'code' ? 'full' : mode()),
    renderHeaderPrefix:(_,ctx)=>checkbox(ctx.item.id),
    enableGutterUtility:true,renderGutterUtility:gutter,
    onLineEnter:(_,ctx)=>queueMicrotask(()=>syncGutter(ctx)),
    onSelectedLinesChange:selection=>{
      if (selection) setPath(selection.id);
      updateActions();
      queueMicrotask(()=>code.getRenderedItems().forEach(syncGutter));
    },
    onPostRender:(element,instance,phase,ctx)=>{
      if (phase !== 'unmount') decorate({element,instance,item:ctx.item});
    },
    unsafeCSS:`[data-column-number]{min-width:calc(5ch + 24px)}
      [data-gutter-utility-slot]{left:0!important;right:auto!important;width:20px!important}
      [data-column-number][data-done]::before{content:'✓';position:absolute;inset:0 auto 0 0;
        width:20px;display:grid;place-items:center;font:bold 14px/1 system-ui;color:light-dark(#166534,#86efac)}
      [data-column-number][data-linked]{background:#235f9b;color:white}
      [data-line][data-linked]{box-shadow:inset 0 0 0 1px #408bd0;background-color:#408bd01c}`
  });
  code.setup(el(id));
  return code;
}
const branch = viewer('code');
const detail = viewer('detail');
branch.subscribeToScroll((top,code)=>{
  if (mode() !== 'full') return;
  const file = code.getScrollAnchor(top+el('code').clientHeight/2)?.id;
  if (file && file !== el('path').title) setPath(file);
});

function itemFor(id,patch) {
  if (!/^@@ -/m.test(patch)) return {id,type:'file',file:{name:id,contents:patch,lang:'text'}};
  const parsed = parse(patch);
  if (parsed.length !== 1) throw Error(`Expected a single Git patch for ${id}.`);
  const fileDiff = parsed[0];
  fileDiff.name = id;
  if ([fileDiff.additionLines,fileDiff.deletionLines].some(lines=>lines.some(line=>line.length>1000)))
    fileDiff.lang = 'text';
  return {id,type:'diff',fileDiff};
}

async function show(file,view='full',line) {
  if (busy) return;
  pending?.abort();
  const controller = pending = new AbortController();
  const {signal} = controller;
  if (compact.matches) browse(false);
  notice();
  setPath(file);
  el('mode').value = view;
  el('mode').disabled = !files.has(file);
  el('code').hidden = view !== 'full';
  el('detail').hidden = view === 'full';
  const code = current();
  code.clearSelectedLines();
  anchor = line ? {file,line} : undefined;
  try {
    if (view === 'full') {
      const item = branch.getItem(file);
      if (!item) throw Error(`Not in the branch diff: ${file}`);
      if (!files.get(file).parts) notice('This checkpoint differs from the branch. Use Remaining or Reviewed for individual changes.');
      const diff = item.fileDiff;
      if (line && diff && !diff.hunks.some(h=>line>=h.additionStart && line<h.additionStart+h.additionCount)) {
        if (diff.type !== 'change') throw Error(`No line ${line} in ${file}.`);
        if (diff.isPartial) {
          const pair = await context(file,view,signal);
          if (signal.aborted) return;
          if (diff.isPartial) {
            const hydrated = hydratePartialDiff('clone',diff,pair,{disableLineMatching:true});
            branch.updateItem({...item,fileDiff:hydrated,version:1});
          }
        }
        if (line > branch.getItem(file).fileDiff.additionLines.length) throw Error(`No line ${line} in ${file}.`);
        branch.scrollTo({type:'item',id:file,align:'start'});
        branch.render(true);
        const rendered = branch.getRenderedItems().find(r=>r.id===file);
        if (!rendered) throw Error(`Could not reveal ${file}:${line}.`);
        rendered.instance.revealLine(line,'additions');
        branch.render(true);
      }
    } else {
      detail.setItems([]);
      const value = await read(`file?${new URLSearchParams({file,mode:view})}`,signal);
      if (signal.aborted) return;
      if (value.patch === '') return notice('No changes in this comparison.');
      let item;
      if (view === 'source') {
        const contents = value.contents;
        if (contents.includes('\0')) throw Error('Binary source cannot be displayed.');
        if (line && line > contents.split(/(?<=\n)/).length) throw Error(`No line ${line} in ${file}.`);
        item = {id:file,type:'file',file:{name:file,contents}};
      } else {
        item = itemFor(file,value.patch);
        if (item.fileDiff) item.parts = blocks(item.fileDiff).map(b=>({...b,mode:view}));
      }
      detail.setItems([item]);
    }
    code.scrollTo(line ? {type:'line',id:file,lineNumber:line,side:view==='source'?undefined:'additions',align:'center'}
      : {type:'item',id:file,align:'start'});
    repaint();
  } catch (error) {
    if (!signal.aborted) notice(error.message,true);
  }
}
el('mode').onchange = () => show(el('path').title,mode());

function apply(file,action,scope) {
  const {mode,side,first,last,change} = action;
  if (scope === 'change') {
    const index = side === 'additions' ? change.newIndex : change.oldIndex;
    return mark(file,{mode,side,scope:'lines',first:index+1,last:index+change[side]});
  }
  return mark(file,{mode,side,scope,first,last});
}
for (const scope of ['lines','change']) el(scope).onclick = () => {
  const action = selected();
  if (action) apply(current().getSelectedLines().id,action,scope);
};

function lock(locked) {
  busy = locked;
  el('refresh').disabled = el('sidebar').inert = el('code').inert = el('detail').inert = locked;
  el('mode').disabled = locked || !files.has(el('path').title);
  updateActions();
}

async function mark(file,action) {
  if (busy) return;
  pending?.abort();
  lock(true);
  notice();
  let problem;
  try {
    state = await request(`review?${new URLSearchParams({file,...action})}`,
      {method:'PUT',headers:{'If-Match':state.etag}});
    progress(file,state.progress);
    updateList();
    current().clearSelectedLines();
  } catch (error) {
    if (error.status === 400) return notice(error.message,true);
    problem = error.status === 412 ? 'Review changed. Refreshed without applying your selection.'
      : `${error.message} Reloaded the saved state without retrying.`;
  } finally {
    lock(false);
  }
  if (problem) return refresh(problem);
  if (mode() !== 'full' && mode() !== 'source' && el('path').title === file)
    return show(file,mode());
  repaint();
}

async function refresh(message) {
  if (busy) return;
  const initial = !state;
  pending?.abort();
  lock(true);
  notice('Refreshing...');
  try {
    const [snapshot,views] = await Promise.all([request('review'),request('diagrams')]);
    const data = await request('diff',{headers:{'If-Match':snapshot.etag}});
    const patches = data.patch ? data.patch.split(/(?=^diff --git )/m) : [];
    if (patches.length !== data.files.length) throw Error('The Git file list and patch disagree.');
    const items = data.files.map((id,i)=>itemFor(id,patches[i]));
    state = snapshot;
    el('revision').textContent = `${state.ref} ... ${state.head.slice(0,8)}`;
    maps = views;
    el('diagrams').disabled = !maps.length;
    if (maps.length && !map.hasAttribute('src')) map.src = 'map';
    else if (maps.length) sendMaps();
    if (initial || !maps.length) sidebar(maps.length>0);
    const partial = new Map(data.progress);
    files.clear();
    for (const item of items) {
      files.set(item.id,{blocks:item.fileDiff ? blocks(item.fileDiff) : []});
      progress(item.id,partial.get(item.id));
    }
    updateList();
    branch.clearSelectedLines();
    branch.setItems([]);
    branch.setItems(items);
  } catch (error) {
    return notice(error.message,true);
  } finally {
    lock(false);
  }
  const file = files.has(el('path').title) ? el('path').title : files.keys().next().value;
  if (!file) return notice('No changes between the merge base and HEAD.');
  await show(file);
  if (message) notice(message);
}
el('refresh').onclick = () => refresh();
refresh();
