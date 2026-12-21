import assert from 'node:assert/strict';
import test from 'node:test';
import {createBreadcrumbs,jumpPosition} from './navigation.mjs';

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

test('breadcrumbs keep separate locations, replace old positions and evict the oldest',()=>{
  const history = createBreadcrumbs(2);
  const a = {view:'full',file:'a',line:1};
  const b = {...a,line:2}, c = {...a,view:'source'}, d = {...a,file:'d'};
  history.jump(a,b,40);
  history.jump(b,c,90);
  assert.equal(history.jump(c,a,0),40);
  history.jump(a,d,12);
  assert.equal(history.jump(d,b),undefined);
  assert.equal(history.jump(b,c),0);
  assert.equal(history.jump(c,a),12);
});
