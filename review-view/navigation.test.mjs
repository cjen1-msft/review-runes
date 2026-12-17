import assert from 'node:assert/strict';
import test from 'node:test';
import {jumpPosition} from './navigation.mjs';

const jump = (y,selected=false,inset=0) =>
  jumpPosition({height:1000,top:y-10,rowHeight:20,inset,selected});

test('first click highlights in the inclusive middle band; repeat centres',()=>{
  for (const y of [100,350,900]) {
    assert.equal(jump(y),null);
    assert.equal(jump(y,true),500);
  }
  assert.equal(jump(99),100);
  assert.equal(jump(901),900);
  assert.equal(jump(901,true),500);
});

test('up to two screens beyond either edge uses the near margin, farther centres',()=>{
  for (const selected of [false,true]) {
    assert.equal(jump(-2000,selected),100);
    assert.equal(jump(-2001,selected),500);
    assert.equal(jump(3000,selected),900);
    assert.equal(jump(3001,selected),500);
  }
});

test('a line obscured by sticky headers lands below them',()=>{
  assert.equal(jump(110,false,125),135);
  assert.equal(jump(110,true,125),135);
  assert.equal(jump(135,false,125),null);
});
