import assert from 'node:assert/strict';
import test from 'node:test';
import {createRequire} from 'node:module';
import {findEnclosingFunction} from './functions.mjs';

const require = createRequire(import.meta.url);
const {
  grammarFor,
  extractFunctions,
  clearBlobCache,
  blobCacheSize
} = require('./functions.js');

test('Tree-sitter C++ (.h) handles multiline signatures, default brace args, Allman braces, nested if/try/catch/calls', async () => {
  clearBlobCache();
  assert.equal(grammarFor('src/node/rpc/network_identity_subsystem.h'), 'cpp');
  const src = `namespace ccf {
  class NetworkIdentitySubsystem {
  public:
    void start_with_config(const Config& cfg = {})
    {
      run(cfg);
    }

    void start_pq_chain(const CurrentServiceIdentity& current)
    {
      const auto pq_key = network_identity->get_pq_key_pair();
      if (pq_key == nullptr)
      {
        if (current.pq_endorsement.has_value())
        {
          fail_pq_fetching("missing key");
        }
        return;
      }
      pq_fetching = true;
    }

    template <typename T>
    void process_pq_endorsement(
      const std::optional<CoseEndorsement>& pq_endorsement,
      const CoseEndorsement& classical) const noexcept
    {
      try
      {
        start_pq_chain(current);
      }
      catch (const std::exception& e)
      {
        fail_pq_fetching(e.what());
      }
      if (!has_ill_formed_epoch_range(endorsement))
      {
        pq_endorsements.emplace(from, endorsement);
      }
    }
  };
}`;

  const spans = await extractFunctions('src/node/rpc/network_identity_subsystem.h', src);
  assert.equal(spans.length, 3);
  assert.deepEqual(spans[0], {
    startLine: 4,
    endLine: 7,
    text: 'void start_with_config(const Config& cfg = {})'
  });
  assert.deepEqual(spans[1], {
    startLine: 9,
    endLine: 21,
    text: 'void start_pq_chain(const CurrentServiceIdentity& current)'
  });
  assert.deepEqual(spans[2], {
    startLine: 24,
    endLine: 40,
    text: 'void process_pq_endorsement('
  });

  // Opening line itself visible -> hidden (null)
  assert.equal(findEnclosingFunction(spans, 9), null);
  // Nested if inside start_pq_chain still resolves to start_pq_chain
  assert.equal(findEnclosingFunction(spans, 16)?.startLine, 9);
  // Between functions -> null
  assert.equal(findEnclosingFunction(spans, 22), null);
  assert.equal(findEnclosingFunction(spans, 23), null);
  assert.equal(findEnclosingFunction(spans, 24), null);
  // Call to start_pq_chain() inside process_pq_endorsement resolves to process_pq_endorsement
  assert.equal(findEnclosingFunction(spans, 30)?.startLine, 24);
  assert.equal(findEnclosingFunction(spans, 38)?.startLine, 24);
  // Outside after closing brace -> null
  assert.equal(findEnclosingFunction(spans, 41), null);
});

test('Tree-sitter C++ constructor with member initializer list including brace init', async () => {
  const src = `struct Foo {
  Foo(int x, int y)
    : a{x}, b(y)
  {
    a += b;
  }
};`;
  const spans = await extractFunctions('foo.hpp', src);
  assert.equal(spans.length, 1);
  assert.equal(spans[0].startLine, 2);
  assert.equal(spans[0].endLine, 6);
  assert.equal(spans[0].text, 'Foo(int x, int y)');
  assert.equal(findEnclosingFunction(spans, 5)?.startLine, 2);
});

test('Tree-sitter extracts functions across JS, Python, Rust, Go and caches per blob', async () => {
  clearBlobCache();
  const jsSrc = `if (ready) {
  init();
}
async function show(file, view = 'full') {
  if (file) {
    return file;
  }
}
const render = (x) => {
  return x + 1;
};`;
  const jsSpans = await extractFunctions('app.js', jsSrc);
  const jsCached = await extractFunctions('app.js', jsSrc);
  assert.equal(jsSpans, jsCached);
  assert.equal(blobCacheSize(), 1);
  assert.equal(jsSpans.length, 2);
  assert.equal(jsSpans[0].startLine, 4);
  assert.equal(jsSpans[1].startLine, 9);
  assert.equal(findEnclosingFunction(jsSpans, 2), null);
  assert.equal(findEnclosingFunction(jsSpans, 6)?.startLine, 4);

  const pySpans = await extractFunctions('mod.py', 'def compute(x):\n  if x:\n    return x\n');
  assert.equal(pySpans.length, 1);
  assert.equal(pySpans[0].text, 'def compute(x):');

  const rsSpans = await extractFunctions('lib.rs', 'pub fn handle(x: i32) -> i32 {\n  x + 1\n}\n');
  assert.equal(rsSpans.length, 1);
  assert.equal(rsSpans[0].text, 'pub fn handle(x: i32) -> i32 {');

  const goSpans = await extractFunctions('main.go', 'package main\nfunc serve() {\n  return\n}\n');
  assert.equal(goSpans.length, 1);
  assert.equal(goSpans[0].text, 'func serve() {');

  assert.equal(blobCacheSize(), 4);
});

test('separate Tree-sitter extraction for deletion side vs addition side', async () => {
  const oldSrc = `void start_pq_chain(const CurrentServiceIdentity& current)
{
  old_a();
  old_b();
  old_c();
}`;
  const newSrc = `void start_pq_chain(const CurrentServiceIdentity& current)
{
  new_a();
  if (ok) {
    new_b();
  }
}`;
  const oldSpans = await extractFunctions('subsystem.h', oldSrc);
  const newSpans = await extractFunctions('subsystem.h', newSrc);
  assert.equal(findEnclosingFunction(oldSpans, 4)?.text, 'void start_pq_chain(const CurrentServiceIdentity& current)');
  assert.equal(findEnclosingFunction(newSpans, 5)?.text, 'void start_pq_chain(const CurrentServiceIdentity& current)');
});
