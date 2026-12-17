import assert from 'node:assert/strict';
import test from 'node:test';
import {project,reconcile,selectionFor} from './changes.mjs';

const edit = (oldIndex,newIndex,deletions,additions)=>({oldIndex,newIndex,deletions,additions});
const full = [edit(0,0,1,1),edit(2,2,1,2),edit(4,5,1,1)];
const base = 'a\ncontext\nb\ncontext\nc\n';
const head = 'A\ncontext\nB\nextra\ncontext\nC\n';

test('recover a reviewed replacement when the reverse diff swallowed context',()=>{
  const partial = {
    remaining:[edit(0,0,1,1),edit(5,5,1,1)],
    reviewed:[edit(1,1,3,2)]
  };
  const saved = 'a\ncontext\nB\nextra\ncontext\nc\n';
  assert.equal(project(full,partial),undefined);
  const recovered = reconcile(full,partial,base,head,saved);
  assert.deepEqual(recovered.reviewed,[edit(2,2,2,1)]);
  const parts = project(full,recovered);
  assert.deepEqual(parts.map(p=>p.mode),['remaining','reviewed','remaining']);
  const action = selectionFor(parts,{side:'additions',start:4,end:4});
  assert.deepEqual([action.side,action.first,action.last],['deletions',4,4]);
});

test('anchor on reviewed edits when remaining alignment crosses context',()=>{
  const partial = {remaining:[edit(0,0,3,3)],reviewed:[edit(2,2,1,1)]};
  const saved = 'a\ncontext\nB\ncontext\nc\n';
  const recovered = reconcile(full,partial,base,head,saved);
  assert.deepEqual(recovered.remaining,[edit(0,0,1,1),edit(3,3,0,1),edit(4,5,1,1)]);
  assert.equal(reconcile(full,partial,base,head,saved.replace('B','withdrawn')),undefined);
});
