import assert from 'node:assert/strict';
import {test} from 'node:test';

let result;
globalThis.self = {postMessage:message=>{result = message}};
await import('./dot.js');

async function rows(dot) {
  await self.onmessage({data:{dot,width:900}});
  assert.equal(result.error,undefined);
  return Object.fromEntries([...result.svg.matchAll(/<text[^>]* y="([^"]*)"[^>]*>([^<]*)/g)]
    .map(([,y,label])=>[label,Number(y)]));
}

test('rank=same lines up steps in different clusters', async () => {
  const y = await rows(`digraph {
    subgraph cluster_a { a1 -> a2 -> a3 }
    subgraph cluster_b { b1 -> b3 }
    {rank=same; a1; b1}
    {rank=same; a3; b3}
  }`);
  assert.equal(y.b1,y.a1);
  assert.equal(y.b3,y.a3);
});

test('minlen leaves a gap', async () => {
  const y = await rows('digraph { a1 -> a2 -> a3; b1 -> b3 [minlen=2] }');
  assert.equal(y.b3,y.a3);
});

test('author links and tooltips do not wrap shapes in anchors', async () => {
  await rows('digraph { a [URL="https://example.com" tooltip="hi"]; a -> b [edgeURL="https://example.com"] }');
  assert.doesNotMatch(result.svg,/<a /);
});
