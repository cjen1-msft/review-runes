import {CodeView,hydratePartialDiff,parsePatchFiles} from '@pierre/diffs';
import {blocks,partsFor,rowsFor,editsFor,actionFor,selectionFor} from './changes.mjs';
import {createMountedCache,estimateEntryBytes} from './cache.mjs';
import {findEnclosingFunction} from './functions.mjs';
import {createBreadcrumbs,jumpPosition} from './navigation.mjs';
import {browse,listFiles} from './tree.js';
import {minimap} from './minimap.js';
import {createDockview,themeGithubDark,themeGithubLight} from 'dockview';

const el = id => document.getElementById(id);
const engine = el('engine');
engine.selectedIndex = -1;
const map = document.querySelector('iframe');
const parse = patch => parsePatchFiles(patch,{disableLineMatching:true,throwOnError:true}).flatMap(p=>p.files);
const files = new Map();
let state, etag, maps, pending, anchor, failure, busy = false;
const breadcrumbs = createBreadcrumbs();
let activePane = el('code');
let branch;
const current = () => activePane.hidden ? detail : branch;
const verb = mode => mode === 'remaining' ? 'Review' : 'Reopen';

function notice(text = '',error = false) {
  el('status').textContent = text;
  el('status').toggleAttribute('data-error',error);
}

async function request(route,options={}) {
  const headers = new Headers(options.headers);
  if (engine.value && !headers.has('X-Diff-Engine')) headers.set('X-Diff-Engine',engine.value);
  const response = await fetch(route,{...options,headers});
  if (response.status === 304) return;
  const value = await response.json();
  if (!response.ok) throw Object.assign(Error(value.error),{status:response.status});
  if (response.headers.has('ETag')) value.etag = response.headers.get('ETag');
  return value;
}

// The selector may already name the next engine; the ETag belongs to the loaded one.
const loaded = () => ({'If-Match':etag,'X-Diff-Engine':state.engine});
// Saves change the ETag, so saves and reads that depend on it take turns.
let tail = Promise.resolve();
function serial(task) {
  const result = tail.then(task);
  tail = result.catch(()=>{});
  return result;
}
const read = (route,signal) => serial(()=>request(route,{signal,headers:loaded()}));
const context = (file,view,signal) => read(`file?${new URLSearchParams({file,mode:view})}&context`,signal);

const panes = {diagrams:map,tracker:el('paths'),files:el('browser'),diff:document.querySelector('section')};
const dark = matchMedia('(prefers-color-scheme:dark)');
const theme = () => dark.matches ? themeGithubDark : themeGithubLight;
const dock = createDockview(document.querySelector('main'),{
  theme:theme(),defaultRenderer:'always',disableFloatingGroups:true,
  createComponent:({name})=>({element:panes[name],init(){}}),
  defaultTabComponent:'label',
  createTabComponent:()=>{
    const element = document.createElement('span');
    element.className = 'pane-title';
    return {element,init({api}) {
      element.id = api.id;
      element.textContent = api.title;
      const listener = api.onDidTitleChange(({title})=>{element.textContent = title});
      this.dispose = ()=>listener.dispose();
    }};
  }
});
dark.onchange = ()=>dock.updateOptions({theme:theme()});
const diffPanel = dock.addPanel({id:'diff',component:'diff',title:'Diff'});
const diagrams = dock.addPanel({id:'diagrams',component:'diagrams',title:'Diagrams',
  position:{referencePanel:diffPanel,direction:'left'},initialWidth:Math.min(296,Math.floor(innerWidth/2))});
dock.addPanel({id:'tracker',component:'tracker',title:'Tracker',
  position:{referencePanel:diagrams,direction:'within'},inactive:true});
dock.addPanel({id:'files',component:'files',title:'Files',
  position:{referencePanel:diagrams,direction:'within'},inactive:true});
let path = '';
let layout;
function sendMaps() {
  map.contentWindow.postMessage({views:maps},'*');
}
async function pollDiagrams() {
  const previous = maps;
  try {
    if (!previous || document.hidden || busy) return;
    const views = await request('diagrams',{headers:{'If-None-Match':previous.etag}});
    if (!views || previous !== maps) return;
    maps = views;
    sendMaps();
  } catch (error) {
    console.error('Diagram reload failed:',error);
  } finally {
    setTimeout(pollDiagrams,1000);
  }
}
pollDiagrams();
function findInFile() {
  diffPanel.api.setActive();
  current().openSearch({mode:'find'});
}
window.addEventListener('keydown',event=>{
  if (!(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey ||
      event.key.toLowerCase() !== 'f' || !current().getItem(path)) return;
  event.preventDefault();
  findInFile();
});
window.addEventListener('message',({source,data}) => {
  if (source !== map.contentWindow) return;
  if (data === 'ready') return sendMaps();
  if (data === 'find' && current().getItem(path)) return findInFile();
  if (data?.layout) {
    const {index,width,request} = data.layout;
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
    layout.postMessage({dot,width,request});
    return;
  }
  if (!data || !Object.hasOwn(data,'target')) return;
  const target = data.target;
  if (!target || !['source','review'].includes(target.open) || !Number.isSafeInteger(target.line) ||
      target.line < 1 || typeof target.file !== 'string' || !['old','new'].includes(target.side) ||
      (target.side === 'old' && target.open === 'source')) return notice('Invalid diagram link.',true);
  show(target.file,target.open === 'source' ? 'source' : 'full',target.line,
    target.side === 'old' ? 'deletions' : 'additions');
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
  path = file;
  diffPanel.api.setTitle(file ? file.split('/').pop() : 'Diff');
  for (const button of document.querySelectorAll('.tree button')) {
    if (button.title === file) button.setAttribute('aria-current','page');
    else button.removeAttribute('aria-current');
  }
}

function updateList() {
  const left = state.remaining.length;
  el('count').textContent = `${left} file${left === 1 ? '' : 's'} left`;
  listFiles(el('paths'),state,file=>show(file),checkbox,files,mark);
  setPath(path);
  for (const input of el('editor').querySelectorAll('.check')) syncCheck(input);
}

function progress(file,partial) {
  const entry = files.get(file);
  entry.partial = partial ?? null;
  entry.parts = partsFor(entry.blocks,partial,!state.remaining.includes(file));
}

function selected() {
  const selection = current().getSelectedLines();
  if (!selection || busy) return;
  return selectionFor(parts(selection.id),selection.range);
}

function parts(file) {
  if (current() === branch) return files.get(file)?.parts;
}

function updateActions() {
  const action = selected();
  if (action?.ranges) {
    el('change').hidden = true;
    el('lines').hidden = false;
    el('lines').textContent = `${verb(action.mode)} selection`;
    return;
  }
  const block = action?.change;
  const replacement = block?.additions && block.deletions;
  const label = verb(action?.mode);
  el('change').hidden = !action || (!replacement && action.last-action.first+1 === block[action.side]);
  if (action) el('change').textContent = `${label} change (-${block.deletions} +${block.additions})`;
  el('lines').hidden = !action || !!action.whole;
  el('lines').textContent = `${label} ${action?.first === action?.last ? 'line' : 'selection'}`;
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

// Pierre pins the tick to a selection. Move it to a change hovered outside one.
let hovered;
function hoverLine(line,{item,instance}) {
  hovered = undefined;
  if (current().getSelectedLines()?.id !== item.id || line.event.buttons ||
      line.numberElement.hasAttribute('data-selected-line')) return;
  const {lineNumber,annotationSide:side} = line;
  if (!actionFor(parts(item.id),{start:lineNumber,end:lineNumber,side})) return;
  hovered = {lineNumber,side};
  instance.interactionManager.showUtilityOnLine(line);
}

function gutterAction(file,line) {
  if (busy) return;
  const selection = current().getSelectedLines();
  const outside = hovered && hovered.lineNumber === line?.lineNumber && hovered.side === line.side;
  if (selection?.id === file && !outside) {
    const action = selected();
    if (action) return {...action,scope:action.whole ? 'change' : 'lines'};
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
  const count = action.change && action.change.additions + action.change.deletions;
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
    cell.toggleAttribute('data-linked',anchor?.file === item.id && anchor.line === Number(target) && side === anchor.side);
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

function viewer(target, isDetail = false) {
  const container = typeof target === 'string' ? el(target) : target;
  const code = new CodeView({
    diffStyle:'unified',diffIndicators:'classic',overflow:'wrap',stickyHeaders:true,
    disableFileHeader:isDetail,enableLineSelection:true,hunkSeparators:'line-info',
    expandUnchanged:true,lineDiffType:'none',tokenizeMaxLineLength:0,
    parseDiffOptions:{disableLineMatching:true},
    renderHeaderPrefix:(_,ctx)=>checkbox(ctx.item.id),
    pointerEventsOnScroll:true,enableGutterUtility:true,renderGutterUtility:gutter,
    onLineEnter:(line,ctx)=>{
      hoverLine(line,ctx);
      queueMicrotask(()=>syncGutter(ctx));
    },
    onSelectedLinesChange:selection=>{
      hovered = undefined;
      if (selection) setPath(selection.id);
      updateActions();
      queueMicrotask(()=>code.getRenderedItems().forEach(syncGutter));
    },
    onPostRender:(element,instance,phase,ctx)=>{
      if (phase !== 'unmount') {
        decorate({element,instance,item:ctx.item});
        if (isDetail || container === activePane) scheduleSticky();
        // A late render adds fresh controls to a pane that is already in the background.
        else setPaneInteractive(container,false);
      }
    },
    unsafeCSS:`[data-column-number]{min-width:calc(5ch + 24px)}
      [data-gutter-utility-slot]{left:0!important;right:auto!important;width:20px!important}
      [data-column-number][data-done]::before{content:'✓';position:absolute;top:0;left:0;
        width:20px;text-align:center;font:bold 14px system-ui;line-height:inherit;color:light-dark(#166534,#86efac)}
      [data-column-number][data-linked]{background:#235f9b;color:white}
      [data-line][data-linked]{box-shadow:inset 0 0 0 1px #408bd0;background-color:#408bd01c}`
  });
  code.setup(container);
  return code;
}
const emptyPane = activePane;
const emptyCode = viewer(emptyPane);
branch = emptyCode;
const detail = viewer('detail',true);
let sourceSpans;
el('detail').addEventListener('scroll',scheduleSticky,{passive:true});
const overview = minimap(el('minimap'));
const mountedPanes = createMountedCache({
  dispose(key, entry) {
    entry.code.cleanUp();
    entry.pane.remove();
    overview.evict(key);
  }
});

const fnSticky = el('fn-sticky');
const fnLineEl = fnSticky.querySelector('.fn-line');
const fnTextEl = fnSticky.querySelector('.fn-text');
let stickyRaf = 0;
let stickyKey = '';

function hideSticky() {
  if (stickyKey === '') return;
  stickyKey = '';
  fnSticky.hidden = true;
}

function updateSticky() {
  stickyRaf = 0;
  const source = current() === detail;
  const pane = source ? el('detail') : activePane;
  const spans = source ? sourceSpans : mountedPanes.get(path)?.fnSpans;
  if (!spans || (!spans.oldSpans.length && !spans.newSpans.length)) return hideSticky();
  const root = pane.querySelector('diffs-container')?.shadowRoot;
  if (!root) return hideSticky();
  const paneRect = pane.getBoundingClientRect();
  const header = root.querySelector('[data-diffs-header]');
  const headerHeight = header ? Math.max(0, Math.round(header.getBoundingClientRect().bottom - paneRect.top)) : 0;
  const clipTop = paneRect.top + headerHeight;
  // Measure the same boundary even when hidden, or the header can toggle itself.
  const bodyTop = clipTop + fnSticky.getBoundingClientRect().height;
  let topRow = null;
  for (const row of root.querySelectorAll('[data-line]')) {
    if (row.getBoundingClientRect().bottom > bodyTop + 1) {
      topRow = row;
      break;
    }
  }
  if (!topRow) return hideSticky();
  const topLine = Number(topRow.dataset.line);
  if (!topLine) return hideSticky();
  const isDel = topRow.dataset.lineType === 'change-deletion';
  const span = findEnclosingFunction(isDel ? spans.oldSpans : spans.newSpans, topLine);
  if (!span) return hideSticky();
  for (const row of root.querySelectorAll(`[data-line="${span.startLine}"]`)) {
    const rowIsDel = row.dataset.lineType === 'change-deletion';
    if (rowIsDel === isDel && row.getBoundingClientRect().top >= clipTop - 1) return hideSticky();
  }
  const key = `${path}:${isDel ? 'd' : 'a'}:${span.startLine}:${headerHeight}`;
  if (key === stickyKey) return;
  stickyKey = key;
  fnSticky.style.top = `${headerHeight}px`;
  fnSticky.style.right = `${Math.max(0, pane.offsetWidth - pane.clientWidth)}px`;
  fnLineEl.textContent = String(span.startLine);
  fnTextEl.textContent = span.text;
  fnSticky.hidden = false;
}

function scheduleSticky() {
  if (stickyRaf) return;
  stickyRaf = requestAnimationFrame(updateSticky);
}

function setPaneInteractive(pane, active) {
  const roots = [pane, ...Array.from(pane.querySelectorAll('diffs-container'), n => n.shadowRoot).filter(Boolean)];
  for (const root of roots) {
    for (const node of root.querySelectorAll('input,button,a,[tabindex]')) {
      node.tabIndex = active ? 0 : -1;
    }
  }
}

function activatePane(pane, code, showPane = true) {
  if (activePane !== pane) {
    if (activePane.contains(document.activeElement)) document.activeElement.blur();
    activePane.classList.remove('active');
    activePane.removeAttribute('id');
    activePane.setAttribute('aria-hidden','true');
    setPaneInteractive(activePane,false);
    pane.id = 'code';
    pane.classList.add('active');
    pane.removeAttribute('aria-hidden');
    setPaneInteractive(pane,true);
    activePane = pane;
  }
  el('code-host').hidden = !showPane;
  activePane.hidden = !showPane;
  branch = code;
}

function createPane() {
  const pane = document.createElement('div');
  pane.className = 'code-pane';
  pane.setAttribute('aria-label','Code');
  pane.setAttribute('aria-hidden','true');
  pane.addEventListener('scroll', () => {
    if (pane === activePane) scheduleSticky();
  }, {passive: true});
  el('code-host').appendChild(pane);
  return {pane,code:viewer(pane)};
}

function clearMountedPanes() {
  breadcrumbs.clear();
  anchor = undefined;
  hideSticky();
  activatePane(emptyPane,emptyCode,true);
  emptyCode.clearSelectedLines();
  emptyCode.setItems([]);
  mountedPanes.clear();
  overview.reset();
}

function syncLinked(code, line) {
  for (const {element} of code.getRenderedItems()) {
    const root = element.shadowRoot;
    if (!root) continue;
    for (const cell of root.querySelectorAll('[data-linked]')) cell.removeAttribute('data-linked');
    if (line) {
      for (const cell of root.querySelectorAll(`[data-line="${line}"],[data-column-number="${line}"]`)) {
        if ((cell.dataset.lineType === 'change-deletion') === (anchor.side === 'deletions'))
          cell.setAttribute('data-linked','');
      }
    }
  }
}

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

function lineTarget({file,line,view,side}) {
  return {type:'line',id:file,lineNumber:line,side:view === 'full' ? side : undefined,align:'center'};
}

function placement(code,target,selected=false) {
  const rect = code.getScrollTargetRect(target);
  if (rect) {
    const height = code.getHeight();
    const top = code.getItemTopOffset()+rect.top-code.getScrollTop();
    const header = target.side ? activePane.querySelector('diffs-container')?.shadowRoot
      ?.querySelector('[data-diffs-header]')?.offsetHeight ?? 0 : 0;
    const inset = header + (fnSticky.hidden ? 0 : fnSticky.offsetHeight);
    const y = jumpPosition({height,top,rowHeight:rect.height,inset,selected});
    return {y,offset:height/2-(top+rect.height/2)};
  }
}

function navigationTarget(next,mounted) {
  const code = current();
  const target = lineTarget(next);
  if (mounted) {
    const selected = anchor?.line === next.line && anchor.side === next.side;
    const y = placement(code,target,selected)?.y;
    if (y === null) {
      breadcrumbs.jump(anchor,next);
      return;
    }
    if (y !== undefined) target.offset = code.getHeight()/2-y;
    if (selected) return target;
  }
  const previous = anchor && code.getItem(anchor.file) && placement(code,lineTarget(anchor));
  const offset = breadcrumbs.jump(anchor,next,previous?.y === null ? previous.offset : undefined);
  if (offset !== undefined) target.offset = offset;
  return target;
}

function initialTarget(file,first) {
  if (!first) return {type:'item',id:file,align:'start'};
  const side = first.deletions ? 'deletions' : 'additions';
  const lineNumber = 1+(first.deletions ? first.oldIndex : first.newIndex);
  return {type:'line',id:file,lineNumber,side,align:'center'};
}

async function show(file,view='full',line,side='additions') {
  if (busy) return;
  pending?.abort();
  const controller = pending = new AbortController();
  const {signal} = controller;
  diffPanel.api.setActive();
  notice();
  if (side === 'deletions' && !files.get(file)?.blocks.some(
    ({oldIndex,deletions})=>line > oldIndex && line <= oldIndex+deletions)) {
    await show(file);
    return notice(`No deletion at ${file}:${line} in this diff.`,true);
  }
  const mounted = current() === (view === 'full' ? branch : detail) && current().getItem(file);
  const next = line ? {file,line,view,side} : undefined;
  if (mounted && line) {
    const length = mounted.fileDiff?.additionLines.length ?? mounted.file.contents.split(/(?<=\n)/).length;
    if (side === 'additions' && line > length) return notice(`No line ${line} in ${file}.`,true);
    const code = current();
    code.clearSelectedLines();
    const target = navigationTarget(next,true);
    if (target) code.scrollTo(target);
    anchor = next;
    syncLinked(code,line);
    scheduleSticky();
    return;
  }
  const destination = next && navigationTarget(next,false);
  hideSticky();
  sourceSpans = undefined;
  if (view === 'full' && mountedPanes.has(file)) {
    const entry = mountedPanes.touch(file);
    if (side === 'additions' && line && entry.item.fileDiff && line > entry.item.fileDiff.additionLines.length)
      return notice(`No line ${line} in ${file}.`,true);
    setPath(file);
    el('detail').hidden = true;
    activatePane(entry.pane,entry.code,true);
    if (!files.get(file)?.parts) notice('Saved marks no longer align with this diff. Only whole-file review is available.');
    entry.code.clearSelectedLines();
    anchor = next;
    entry.code.scrollTo(destination ?? initialTarget(file,entry.changes[0]));
    overview.show(entry.pane,entry.item,entry.changes,file);
    const {parts} = files.get(file);
    if (entry.parts !== parts) {
      repaint();
      entry.parts = parts;
    } else {
      syncLinked(entry.code,line);
      updateActions();
    }
    mountedPanes.evict(file);
    scheduleSticky();
    return;
  }
  setPath(file);
  el('detail').hidden = view === 'full';
  if (view === 'full') activatePane(emptyPane,emptyCode,true);
  else {
    el('code-host').hidden = true;
    activePane.hidden = true;
  }
  const code = current();
  code.clearSelectedLines();
  anchor = next;
  overview.clear();
  try {
    let item;
    if (view === 'full') {
      item = files.get(file)?.item;
      if (!item) throw Error(`Not in the branch diff: ${file}`);
      if (!files.get(file).parts) notice('Saved marks no longer align with this diff. Only whole-file review is available.');
      emptyCode.setItems([]);
    } else {
      detail.setItems([]);
      const value = await read(`file?${new URLSearchParams({file,mode:view})}`,signal);
      if (signal.aborted) return;
      const contents = value.contents;
      if (contents.includes('\0')) throw Error('Binary source cannot be displayed.');
      if (line && line > contents.split(/(?<=\n)/).length) throw Error(`No line ${line} in ${file}.`);
      sourceSpans = value.functions;
      item = {id:file,type:'file',file:{name:file,contents}};
    }
    const diff = item.fileDiff;
    let fnSpans = view === 'full' ? files.get(file)?.fnSpans : null;
    if (diff?.isPartial && diff.type === 'change') {
      const pair = await context(file,view,signal);
      if (signal.aborted) return;
      item = {...item,fileDiff:hydratePartialDiff('clone',diff,pair,{disableLineMatching:true})};
      if (pair.functions) fnSpans = pair.functions;
      if (view === 'full' && files.has(file)) {
        files.get(file).item = item;
        if (fnSpans) files.get(file).fnSpans = fnSpans;
      }
    }
    if (side === 'additions' && line && item.fileDiff && line > item.fileDiff.additionLines.length)
      throw Error(`No line ${line} in ${file}.`);
    const changes = item.fileDiff ? blocks(item.fileDiff) : [];
    const target = destination ?? initialTarget(file,changes[0]);
    if (view === 'full') {
      const {pane,code:fileCode} = createPane();
      activatePane(pane,fileCode,true);
      fileCode.setItems([item]);
      fileCode.scrollTo(target);
      const entry = {pane,code:fileCode,item,changes,fnSpans,parts:files.get(file).parts};
      mountedPanes.set(file,entry,estimateEntryBytes(item),file);
      if (!fnSpans) {
        read(`functions?${new URLSearchParams({file,mode:'full'})}`,signal).then(spans => {
          if (signal.aborted) return;
          entry.fnSpans = spans;
          if (files.has(file)) files.get(file).fnSpans = spans;
          if (activePane === pane) scheduleSticky();
        }, () => {});
      }
      overview.show(pane,item,changes,file);
      repaint();
      scheduleSticky();
    } else {
      if (!code.getItem(file)) code.setItems([item]);
      code.scrollTo(target);
      overview.show(el('detail'),item,changes);
      repaint();
      scheduleSticky();
    }
  } catch (error) {
    if (!signal.aborted) notice(error.message,true);
  }
}

function apply(file,action,scope) {
  const {mode,side,first,last,change} = action;
  let ranges = action.ranges ?? {[side]:{first,last}};
  if (scope === 'change') {
    const {oldIndex,newIndex,deletions,additions} = change;
    ranges = {};
    if (deletions) ranges.deletions = {first:oldIndex+1,last:oldIndex+deletions};
    if (additions) ranges.additions = {first:newIndex+1,last:newIndex+additions};
  }
  return mark(file,{mode,scope:'selection',ranges:JSON.stringify(ranges)});
}
for (const scope of ['lines','change']) el(scope).onclick = () => {
  const action = selected();
  if (action) apply(current().getSelectedLines().id,action,scope);
};

function lock(locked) {
  busy = locked;
  engine.disabled = locked;
  el('refresh').disabled = el('browser').inert = el('paths').inert = map.inert = el('code-host').inert = el('detail').inert = locked;
  updateActions();
}

function paintMarks() {
  updateList();
  repaint();
  const mounted = mountedPanes.get(path);
  if (mounted?.code === current()) mounted.parts = files.get(path).parts;
}

// Apply a mark locally exactly as the server will. Returns the partial marks.
function applyMark(file,{mode,scope,ranges}) {
  const remaining = new Set(state.remaining), reviewed = new Set(state.reviewed);
  const accept = mode === 'remaining';
  const paths = scope !== 'folder' ? [file] : (accept ? state.remaining :
    state.reviewed.filter(path=>!remaining.has(path))).filter(path=>path.startsWith(file+'/'));
  let partial = null;
  if (scope === 'selection') {
    const {blocks,parts} = files.get(file);
    partial = editsFor(blocks,rowsFor(blocks,parts,mode,JSON.parse(ranges)));
    if (!partial.remaining.length || !partial.reviewed.length) partial = null;
  }
  for (const path of paths) {
    if (partial || !accept) remaining.add(path); else remaining.delete(path);
    if (partial || accept) reviewed.add(path); else reviewed.delete(path);
  }
  const ordered = set=>[...files.keys()].filter(path=>set.has(path));
  state = {...state,remaining:ordered(remaining),reviewed:ordered(reviewed)};
  for (const path of paths) progress(path,partial);
  return partial;
}

const saves = [];
function mark(file,action) {
  if (busy) return;
  notice();
  const before = {state,marks:new Map(Array.from(files,([path,{parts,partial}])=>[path,{parts,partial}]))};
  const partial = applyMark(file,action);
  const shown = JSON.stringify([files.get(file)?.blocks,before.marks.get(file)?.partial]);
  const save = {file,action,before,shown,expected:marksOf(state,partial)};
  saves.push(save);
  current().clearSelectedLines();
  paintMarks();
  serial(()=>persist(save));
}

const marksOf = ({remaining,reviewed},progress)=>JSON.stringify([remaining,reviewed,progress]);

async function persist(save) {
  // An earlier failure has already withdrawn this mark.
  if (!saves.includes(save)) return;
  const {file,action} = save;
  let problem;
  try {
    const saved = await request(`review?${new URLSearchParams({file,...action})}`,
      {method:'PUT',headers:loaded(),body:save.shown});
    if (marksOf(saved,saved.progress) === save.expected) {
      etag = saved.etag;
      return void saves.shift();
    }
    // Git saw it differently, such as retained and accepted rows with equal text.
    if (saves.length === 1 && action.scope !== 'folder') {
      saves.shift();
      etag = saved.etag;
      state = saved;
      progress(file,saved.progress);
      return paintMarks();
    }
    problem = 'Saved marks differ from those shown. Reloaded the saved state.';
  } catch (error) {
    problem = error.status === 412 ? 'Review changed. Refreshed without applying your selection.'
      : `${error.message} Reloaded the saved state without retrying.`;
  }
  // Later marks build on this one. Withdraw them all, even if the reload fails.
  // The old ETag stays with the old marks, so nothing can save until it succeeds.
  saves.length = 0;
  state = save.before.state;
  for (const [path,marks] of save.before.marks) Object.assign(files.get(path),marks);
  paintMarks();
  // A refresh may already be waiting for this save. It reports the failure.
  failure = problem;
  refresh();
}
window.addEventListener('beforeunload',event=>{
  if (saves.length) event.preventDefault();
});

async function refresh() {
  if (busy) return;
  const source = current() === detail && path;
  const linked = anchor;
  pending?.abort();
  lock(true);
  notice('Refreshing...');
  try {
    await tail;
    const [snapshot,views] = await Promise.all([request('review'),request('diagrams')]);
    engine.value = snapshot.engine;
    const data = await request('diff',{headers:{'If-Match':snapshot.etag}});
    const patches = data.patch ? data.patch.split(/(?=^diff --git )/m) : [];
    if (patches.length !== data.files.length) throw Error('The Git file list and patch disagree.');
    const items = data.files.map((id,i)=>itemFor(id,patches[i]));
    state = snapshot;
    etag = snapshot.etag;
    el('revision').textContent = `${state.ref} ... Working tree (${state.head.slice(0,8)})`;
    maps = views;
    if (!map.hasAttribute('src')) map.src = 'map';
    else sendMaps();
    const partial = new Map(data.progress);
    files.clear();
    for (const item of items) {
      files.set(item.id,{item,blocks:item.fileDiff ? blocks(item.fileDiff) : []});
      progress(item.id,partial.get(item.id));
    }
    el('browser').replaceChildren();
    browse(el('browser'),data.root,folder=>read(`files?${new URLSearchParams({folder})}`),
      file=>show(file,'source'));
    updateList();
    clearMountedPanes();
    detail.setItems([]);
    overview.clear();
  } catch (error) {
    if (state) engine.value = state.engine;
    return notice(error.message,true);
  } finally {
    lock(false);
  }
  const message = failure;
  failure = undefined;
  if (source) {
    await show(source,'source',linked?.line);
    if (message) notice(message);
    return;
  }
  const file = files.has(path) ? path : files.keys().next().value;
  if (!file) return notice('No changes between the merge base and working tree.');
  if (linked?.file === file) await show(file,'full',linked.line,linked.side);
  else await show(file);
  if (message) notice(message);
}
el('refresh').onclick = () => refresh();
engine.onchange = () => refresh();
refresh();
