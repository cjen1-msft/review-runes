import assert from 'node:assert/strict';
import test from 'node:test';
import {MOUNTED_CACHE_BYTES, createMountedCache, estimateEntryBytes} from './cache.mjs';

test('estimateEntryBytes scales with hydrated diff lines and pixel ratio', () => {
  const small = estimateEntryBytes({fileDiff: {additionLines: ['a', 'b'], deletionLines: ['a']}}, 1);
  const large = estimateEntryBytes({
    fileDiff: {
      additionLines: Array.from({length: 2000}, () => 'x'.repeat(80)),
      deletionLines: Array.from({length: 2000}, () => 'y'.repeat(80))
    }
  }, 1);
  const hidpi = estimateEntryBytes({fileDiff: {additionLines: ['a'], deletionLines: ['a']}}, 2);
  assert.ok(small > 2 * 1024 * 1024);
  assert.ok(large > small + 4 * 1024 * 1024);
  assert.ok(hidpi > small);
  assert.equal(MOUNTED_CACHE_BYTES, 100 * 1024 * 1024);
});

test('LRU cache evicts least recently used inactive entries above byte budget', () => {
  const disposed = [];
  const cache = createMountedCache({
    budgetBytes: 100,
    dispose(key) { disposed.push(key); }
  });
  cache.set('a', {id: 'a'}, 40, 'a');
  cache.set('b', {id: 'b'}, 40, 'b');
  assert.equal(cache.size, 2);
  assert.equal(cache.totalBytes, 80);

  cache.touch('a');
  cache.set('c', {id: 'c'}, 40, 'c');
  assert.deepEqual(disposed, ['b']);
  assert.equal(cache.has('a'), true);
  assert.equal(cache.has('b'), false);
  assert.equal(cache.has('c'), true);
  assert.equal(cache.totalBytes, 80);
});

test('active entry is preserved even when oversized while inactive entries evict', () => {
  const disposed = [];
  const cache = createMountedCache({
    budgetBytes: 100,
    dispose(key) { disposed.push(key); }
  });
  cache.set('a', {id: 'a'}, 50, 'a');
  cache.set('b', {id: 'b'}, 40, 'b');
  cache.set('huge', {id: 'huge'}, 250, 'huge');
  assert.deepEqual(disposed, ['a', 'b']);
  assert.equal(cache.size, 1);
  assert.equal(cache.has('huge'), true);
  assert.equal(cache.totalBytes, 250);

  cache.set('small', {id: 'small'}, 30, 'small');
  assert.deepEqual(disposed, ['a', 'b', 'huge']);
  assert.equal(cache.size, 1);
  assert.equal(cache.has('small'), true);
  assert.equal(cache.totalBytes, 30);
});

test('clear disposes all entries and resets byte accounting', () => {
  const disposed = [];
  const cache = createMountedCache({
    budgetBytes: 100,
    dispose(key) { disposed.push(key); }
  });
  cache.set('a', {id: 'a'}, 30, 'a');
  cache.set('b', {id: 'b'}, 40, 'b');
  cache.clear();
  assert.deepEqual(disposed, ['a', 'b']);
  assert.equal(cache.size, 0);
  assert.equal(cache.totalBytes, 0);
});
