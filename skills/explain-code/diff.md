# Behaviour diff

Read `git diff --merge-base <base>`. Pick one input that produces a
different result. Show the shared trigger once, then fork into **Before**
and **Now**. Show the changed rule and its observable consequence on each
path. Use words as well as colour. Keep unchanged plumbing out.

For example, when a reader and a key waiter need the same entry:

```dot
digraph {
  peek [label="Read public data" file="src/node/historical_queries.h" line=1742]
  subgraph cluster_before {
    label="Before"; color=red
    old [label="Reader gets a\npartial store"]
  }
  subgraph cluster_now {
    label="Now"; color=green
    keep [label="Keep only the key" file="src/node/historical_queries.h" line=1839]
    wait [label="Reader still waits" file="src/node/test/historical_queries.cpp" line=1552]
    keep -> wait
  }
  peek -> old
  peek -> keep
}
```

Use real working-tree lines. If the old statement is gone, leave it unlinked
rather than pointing to unrelated current code. Use tests as evidence for an
outcome, not as the next production step.

**Check:** Follow each path from the same input. Could it happen in that
version alone? Never connect Before to Now, even with a dashed "replaced by"
arrow. If the fork is too wide, use shorter outcome labels or separate views.
