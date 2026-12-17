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
