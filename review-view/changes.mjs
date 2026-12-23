// Zero-based boundaries, like the Git coordinates used by stageRange.
export function blocks(diff) {
  const result = [];
  for (const h of diff.hunks) {
    let oldIndex = Math.max(0,h.deletionStart-1);
    let newIndex = Math.max(0,h.additionStart-1);
    for (const part of h.hunkContent) {
      if (part.type === 'context') {
        oldIndex += part.lines;
        newIndex += part.lines;
      } else {
        const {deletions,additions} = part;
        result.push({oldIndex,newIndex,deletions,additions});
        oldIndex += deletions;
        newIndex += additions;
      }
    }
  }
  return result;
}

// Read the same boundaries from one file's unified patch, with any context.
export function patchBlocks(patch) {
  const result = [];
  let oldIndex, newIndex, block;
  for (const line of patch.split('\n')) {
    const hunk = line.match(/^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/);
    if (hunk) {
      const [,a,n='1',b,m='1'] = hunk;
      oldIndex = +a-(+n ? 1 : 0);
      newIndex = +b-(+m ? 1 : 0);
      block = undefined;
    } else if (oldIndex === undefined) continue;
    else if (line[0] === ' ') {
      oldIndex++;
      newIndex++;
      block = undefined;
    } else if (line[0] === '-' || line[0] === '+') {
      if (!block) result.push(block = {oldIndex,newIndex,deletions:0,additions:0});
      if (line[0] === '-') oldIndex++, block.deletions++;
      else newIndex++, block.additions++;
    }
  }
  return result;
}

// If one comparison re-aligned repeated text, use the other as the anchor.
// A checkpoint consists of retained base rows followed by accepted HEAD rows
// within each displayed change. Never cross a context boundary.
export function reconcile(full,partial,base,head,saved) {
  const lines = text=>text.split(/(?<=\n)/);
  const checkpoint = lines(saved);
  anchor: for (const mode of ['remaining','reviewed']) {
    const pending = mode === 'remaining';
    const other = lines(pending ? base : head);
    const edits = partial[mode];
    const complement = [];
    let index = 0, offset = 0;
    for (const block of full) {
      const start = pending ? block.newIndex : block.oldIndex;
      const end = start+(pending ? block.additions : block.deletions);
      const first = start+offset;
      let retained = 0;
      while (index < edits.length && edits[index].newIndex <= end) {
        const edit = edits[index++];
        if (edit.newIndex < start || edit.newIndex+edit.additions > end) continue anchor;
        retained += edit.deletions;
        offset += edit.deletions-edit.additions;
      }
      // Retained rows on the opposite side must be an exact subsequence.
      const stop = end+offset;
      const from = pending ? first : stop-retained;
      const origin = pending ? block.oldIndex : block.newIndex;
      const limit = origin+(pending ? block.deletions : block.additions);
      let cursor = origin, savedIndex = first;
      for (let i=from; i<from+retained; i++) {
        let match = cursor;
        while (match < limit && other[match] !== checkpoint[i]) match++;
        if (match === limit) continue anchor;
        if (i !== savedIndex || match !== cursor)
          complement.push({oldIndex:savedIndex,newIndex:cursor,deletions:i-savedIndex,additions:match-cursor});
        savedIndex = i+1;
        cursor = match+1;
      }
      if (stop !== savedIndex || limit !== cursor)
        complement.push({oldIndex:savedIndex,newIndex:cursor,deletions:stop-savedIndex,additions:limit-cursor});
    }
    if (index !== edits.length) continue;
    // Replay the derived edits, including all context, before trusting them.
    const result = [];
    let cursor = 0;
    for (const e of complement) {
      result.push(checkpoint.slice(cursor,e.oldIndex).join(''),
        other.slice(e.newIndex,e.newIndex+e.additions).join(''));
      cursor = e.oldIndex+e.deletions;
    }
    result.push(checkpoint.slice(cursor).join(''));
    if (result.join('') !== (pending ? base : head)) continue;
    const candidate = {...partial,[pending ? 'reviewed' : 'remaining']:complement};
    if (project(full,candidate)) return candidate;
  }
}

// Both Git comparisons start at the checkpoint. Walk them together to put
// each action on the fixed base -> HEAD display. Never guess when a later
// commit has withdrawn reviewed text or Git has aligned the hunks differently.
export function project(full,partial) {
  const edits = [
    ...partial.remaining.map(edit=>({...edit,mode:'remaining'})),
    ...partial.reviewed.map(edit=>({...edit,mode:'reviewed'}))
  ].sort((a,b)=>a.oldIndex-b.oldIndex || a.deletions-b.deletions);
  let baseOffset = 0, headOffset = 0, end = 0;
  const display = [];
  for (let i=0;i<edits.length;i++) {
    const edit = edits[i];
    // A reviewed run may contain gaps that are still pending (or vice versa).
    const next = edits[i+1];
    if (next && next.oldIndex < edit.oldIndex+edit.deletions) {
      if (next.deletions || next.mode === edit.mode) return;
      const length = next.oldIndex-edit.oldIndex;
      const split = {...edit,oldIndex:next.oldIndex,deletions:edit.deletions-length};
      // Retained base lines precede accepted HEAD lines in a replacement.
      if (edit.mode === 'reviewed') split.additions = 0;
      else edit.additions = 0;
      edits.splice(i+2,0,split);
      edit.deletions = length;
    }
    const {oldIndex,deletions,additions,mode} = edit;
    if (oldIndex < end) return;
    end = oldIndex + deletions;
    const reverse = mode === 'reviewed';
    display.push({oldIndex:oldIndex+baseOffset,newIndex:oldIndex+headOffset,
      deletions:reverse ? additions : deletions, additions:reverse ? deletions : additions,
      mode,edit});
    if (reverse) baseOffset += additions-deletions;
    else headOffset += additions-deletions;
  }
  let index = 0;
  for (const block of full) {
    let removed = 0, added = 0;
    while (removed < block.deletions || added < block.additions) {
      const part = display[index++];
      if (!part || part.oldIndex !== block.oldIndex+removed || part.newIndex !== block.newIndex+added) return;
      removed += part.deletions;
      added += part.additions;
      part.block = block;
    }
    if (removed !== block.deletions || added !== block.additions) return;
  }
  if (index === display.length) return display;
}

// Display parts for a file. Without partial marks, it is wholly one mode.
export function partsFor(full,partial,reviewed) {
  if (partial) return project(full,partial);
  return full.map(block=>({...block,block,mode:reviewed ? 'reviewed' : 'remaining',edit:reviewed ? {
    oldIndex:block.newIndex,newIndex:block.oldIndex,deletions:block.additions,additions:block.deletions
  } : block}));
}

// Which displayed rows of each block are reviewed, after flipping the ranges
// selected in one mode. Ranges use that mode's checkpoint edit coordinates.
export function rowsFor(full,parts,mode,ranges = {}) {
  const rows = new Map(full.map(block=>[block,{deletions:[],additions:[]}]));
  for (const {block,edit,mode:current,...part} of parts) {
    const reviewed = current === 'reviewed';
    for (const [side,index] of [['deletions','oldIndex'],['additions','newIndex']]) {
      const old = (side === 'deletions') !== reviewed;
      const range = current === mode && ranges[old ? 'deletions' : 'additions'];
      const start = edit[old ? 'oldIndex' : 'newIndex'];
      for (let i=0; i<part[side]; i++) {
        const line = start+i+1;
        const selected = range && line >= range.first && line <= range.last;
        rows.get(block)[side][part[index]-block[index]+i] = selected ? !reviewed : reviewed;
      }
    }
  }
  return full.map(block=>rows.get(block));
}

// Express row marks as edits from the checkpoint to HEAD and to the base.
export function editsFor(full,rows) {
  const partial = {remaining:[],reviewed:[]};
  let offset = 0;
  full.forEach((block,i)=>{
    const {deletions,additions} = rows[i];
    const retained = deletions.filter(done=>!done).length;
    const accepted = additions.filter(Boolean).length;
    const start = block.oldIndex+offset;
    const gaps = (edits,index,newIndex,present,before,after)=>{
      let edit = {oldIndex:index,newIndex,deletions:before,additions:0};
      index += before;
      const push = ()=>{if (edit.deletions || edit.additions) edits.push(edit)};
      present.forEach((kept,row)=>{
        if (!kept) return edit.additions++;
        push();
        edit = {oldIndex:++index,newIndex:newIndex+row+1,deletions:0,additions:0};
      });
      edit.deletions += after;
      push();
    };
    gaps(partial.remaining,start,block.newIndex,additions,retained,0);
    gaps(partial.reviewed,start,block.oldIndex,deletions.map(done=>!done),0,accepted);
    offset += accepted-(block.deletions-retained);
  });
  return partial;
}

// Build the checkpoint: context from one side, then retained base rows and
// accepted HEAD rows. Undefined if a missing final newline would join rows.
export function checkpointText(full,rows,base,head,mode) {
  const lines = text=>text.split(/(?<=\n)/);
  const before = lines(base), after = lines(head);
  const result = [];
  let oldIndex = 0, newIndex = 0;
  const context = (oldEnd,newEnd)=>{
    for (const line of mode === 'remaining' ? after.slice(newIndex,newEnd) : before.slice(oldIndex,oldEnd))
      result.push(line);
  };
  full.forEach((block,i)=>{
    context(block.oldIndex,block.newIndex);
    rows[i].deletions.forEach((done,row)=>{if (!done) result.push(before[block.oldIndex+row])});
    rows[i].additions.forEach((done,row)=>{if (done) result.push(after[block.newIndex+row])});
    oldIndex = block.oldIndex+block.deletions;
    newIndex = block.newIndex+block.additions;
  });
  context();
  const text = result.filter(Boolean);
  if (text.slice(0,-1).every(line=>line.endsWith('\n'))) return text.join('');
}

// Whether these rows describe the saved text. Only context may carry either
// side's indentation; retained and accepted rows must match exactly.
export function reproduces(full,rows,base,head,saved) {
  const [text,...sides] = [saved,...['remaining','reviewed'].map(mode=>
    checkpointText(full,rows,base,head,mode))].map(value=>value?.split(/(?<=\n)/));
  return sides.every(side=>side?.length === text.length) &&
    text.every((line,i)=>sides.some(side=>side[i] === line));
}

// Reviewed text was edited later, so no marks describe the checkpoint exactly.
// Keep the rows whose reviewed text survives and reopen the rest. Text that
// could have come from either side stays unreviewed.
export function salvage(full,partial,base,head,saved) {
  const lines = text=>text.split(/(?<=\n)/).filter(Boolean);
  const before = lines(base), after = lines(head), checkpoint = lines(saved);
  const same = (a,b)=>a?.trimStart() === b?.trimStart();
  // Which row on the other side each checkpoint row was aligned with.
  const align = (edits,other)=>{
    const result = [];
    let i = 0, j = 0;
    for (const e of [...edits,{oldIndex:checkpoint.length,newIndex:other.length,deletions:0,additions:0}]) {
      for (; i < e.oldIndex && j < e.newIndex; i++, j++)
        if (same(checkpoint[i],other[j])) result[i] = j;
      i = e.oldIndex+e.deletions;
      j = e.newIndex+e.additions;
    }
    return result;
  };
  const toHead = align(partial.remaining,after), toBase = align(partial.reviewed,before);
  const accepted = new Set(toHead.filter((_,i)=>toBase[i] === undefined));
  const retained = new Set(toBase);
  const unmatched = new Set(checkpoint.filter((_,i)=>toBase[i] === undefined).map(line=>line.trimStart()));
  const rows = full.map(({oldIndex,newIndex,deletions,additions})=>({
    deletions:Array.from({length:deletions},(_,i)=>
      !retained.has(oldIndex+i) && !unmatched.has(before[oldIndex+i].trimStart())),
    additions:Array.from({length:additions},(_,i)=>accepted.has(newIndex+i))
  }));
  const text = checkpointText(full,rows,base,head,'remaining');
  if (text !== undefined) return {partial:editsFor(full,rows),text};
}

// In unified order, each change has deletion rows followed by addition rows.
// A continuous selection covers at most one interval per side of the checkpoint.
export function selectionFor(parts,{start,end,side,endSide=side}) {
  if (!parts || !side) return;
  const actions = [];
  for (const part of parts) {
    const {oldIndex,newIndex,deletions,additions} = part.block ?? part;
    const position = (line,column) => {
      if (column === 'deletions') {
        const n = line-oldIndex;
        return n > deletions ? n+additions : n;
      }
      const n = line-newIndex;
      return n > 0 ? n+deletions : n;
    };
    const a = position(start,side), b = position(end,endSide);
    const first = Math.max(1,Math.min(a,b));
    const last = Math.min(deletions+additions,Math.max(a,b));
    if (first > last) continue;
    for (const column of ['deletions','additions']) {
      const old = column === 'deletions';
      const offset = old ? part.oldIndex : part.newIndex;
      const origin = old ? oldIndex : newIndex-deletions;
      const from = Math.max(offset+1,origin+first);
      const to = Math.min(offset+part[column],origin+last);
      if (from <= to) actions.push(actionFor([part],{side:column,start:from,end:to}));
    }
  }
  if (actions.length < 2) return actions[0];
  if (actions.length === 2 && actions[0].change === actions[1].change &&
      actions.every(a=>a.last-a.first+1 === a.change[a.side]))
    return {...actions[0],whole:true};
  const mode = actions.some(a=>a.mode==='remaining') ? 'remaining' : 'reviewed';
  const ranges = {};
  for (const action of actions) {
    if (action.mode !== mode) continue;
    const {side,first,last} = action;
    ranges[side] ??= {first,last};
    ranges[side].last = last;
  }
  return {mode,ranges};
}

export function actionFor(parts,range) {
  const {side,endSide,start,end} = range;
  if (!side || (endSide && side !== endSide)) return;
  const first = Math.min(start,end);
  const last = Math.max(start,end);
  const offset = side === 'additions' ? 'newIndex' : 'oldIndex';
  const part = parts?.find(p => first > p[offset] && last <= p[offset]+p[side]);
  if (!part) return;
  const {mode,edit} = part;
  const target = edit && mode === 'reviewed' ? (side === 'additions' ? 'deletions' : 'additions') : side;
  const change = edit ?? part;
  const delta = change[target === 'additions' ? 'newIndex' : 'oldIndex'] - part[offset];
  return {mode,side:target,first:first+delta,last:last+delta,change};
}
