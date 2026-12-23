import assert from 'node:assert/strict';
import test from 'node:test';
import {checkpointText,editsFor,partsFor,patchBlocks,project,reconcile,reproduces,rowsFor,salvage,selectionFor} from './changes.mjs';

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

test('read block boundaries from a patch with context',()=>{
  assert.deepEqual(patchBlocks(`diff --git a/a b/a
--- a/a
+++ b/a
@@ -1,4 +1,4 @@
--- old
+++ new
 context
-gone
 context
+tail
\\ No newline at end of file
@@ -9,0 +10 @@ f()
+x
`),[edit(0,0,1,1),edit(2,2,1,0),edit(4,3,0,1),edit(9,9,0,1)]);
});

test('every row mark round-trips and matches replaying its edits',()=>{
  const full = [edit(1,1,2,3),edit(4,5,2,1)];
  const base = 'c\nx\nx\n  c\ny\ny\nc\n';
  const head = 'c\nx\nA\nx\n    c\nB\nc\n';
  const replay = (text,edits,target)=>{
    const lines = text.split(/(?<=\n)/), desired = target.split(/(?<=\n)/);
    for (const e of edits.toReversed())
      lines.splice(e.oldIndex,e.deletions,...desired.slice(e.newIndex,e.newIndex+e.additions));
    return lines.join('').replace(/^ +/gm,'');
  };
  for (let bits=0; bits<256; bits++) {
    const row = i=>Boolean(bits & 1<<i);
    const rows = [{deletions:[row(0),row(1)],additions:[row(2),row(3),row(4)]},
      {deletions:[row(5),row(6)],additions:[row(7)]}];
    const partial = editsFor(full,rows);
    const parts = project(full,partial);
    assert.ok(parts,`marks ${bits}`);
    assert.deepEqual(rowsFor(full,parts),rows);
    const text = checkpointText(full,rows,base,head,'remaining');
    assert.equal(replay(text,partial.remaining,head),head.replace(/^ +/gm,''));
    assert.equal(replay(text,partial.reviewed,base),base.replace(/^ +/gm,''));
    // Each displayed row can be flipped alone, wherever earlier marks put it.
    for (const [side,index] of [['deletions','oldIndex'],['additions','newIndex']])
      full.forEach((block,b)=>rows[b][side].forEach((done,i)=>{
        const line = block[index]+i+1;
        const action = selectionFor(parts,{side,start:line,end:line});
        const expected = structuredClone(rows);
        expected[b][side][i] = !done;
        assert.deepEqual(rowsFor(full,parts,action.mode,{[action.side]:action}),expected);
      }));
  }
});

test('completing or reopening every row restores the exact file, including indentation',()=>{
  const full = [edit(1,1,1,1)];
  const base = '  stay\nold\n', head = '    stay\nnew';
  const all = {deletions:{first:1,last:9},additions:{first:1,last:9}};
  const reviewed = rowsFor(full,partsFor(full,null,false),'remaining',all);
  assert.equal(checkpointText(full,reviewed,base,head,'remaining'),head);
  const reopened = rowsFor(full,partsFor(full,null,true),'reviewed',all);
  assert.equal(checkpointText(full,reopened,base,head,'reviewed'),base);
  const joined = [{deletions:[false],additions:[true]}];
  assert.equal(checkpointText(full,joined,'  stay\nold',head,'remaining'),undefined);
});

test('saved rows may differ in indentation only on context',()=>{
  const full = [edit(1,1,1,1)];
  const rows = [{deletions:[false],additions:[false]}];
  const matches = saved=>reproduces(full,rows,'  c\n  old\n','    c\n    new\n',saved);
  assert.ok(matches('  c\n  old\n'));
  assert.ok(matches('    c\n  old\n'));
  assert.ok(!matches('  c\n    old\n'));
});

test('text that could come from either side stays unreviewed',()=>{
  const full = [edit(0,0,1,2)];
  // The saved brace aligns with an added brace, but the base has it too.
  const partial = {remaining:[edit(0,0,1,1)],reviewed:[edit(0,0,1,0)]};
  const {partial:kept,text} = salvage(full,partial,'}\n','new\n}\n','edited\n}\n');
  assert.equal(text,'}\n');
  assert.deepEqual(rowsFor(full,project(full,kept)),[{deletions:[false],additions:[false,false]}]);
});
