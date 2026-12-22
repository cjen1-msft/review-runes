# Behaviour diff

Read `git diff --merge-base <base>`. First finish this sentence:
“Given the same ___, previously ___, now ___, because ___.”
Compare the same actor at the same point in both versions. Show the
changed rule and its consequence, not the order in which you read the diff.

For example, what does a direct reader get when a key waiter needs the
same entry? Put the shared input above two stacked answers. Each starts
from that input, so only the steps *inside* an answer need visible arrows.

```dot
digraph {
  peek [label="Reader and key waiter\nshare a public-only read" file="src/node/historical_queries.h" line=1742]
  subgraph cluster_before {
    label="Before"; color=red
    trust [label="Cache the partial store"]
    old [label="Reader gets a store\nmissing private writes"]
    trust -> old
  }
  subgraph cluster_now {
    label="Now"; color=green
    keep [label="Keep only the key" file="src/node/historical_queries.h" line=1839]
    wait [label="Reader waits for\na full read" file="src/node/test/historical_queries.cpp" line=1552]
    keep -> wait
  }
  peek -> trust [style=invis]
  old -> keep [style=invis]
}
```

Link removed statements with `side="old"` and the line number from the
minus side of the diff. Use working-tree lines for current statements.
Use tests as evidence for an
outcome, not as the next production step.

**Reader question:** What would the reader get in each version, and why?
If a shared fork fits, it can show the same comparison side by side.
