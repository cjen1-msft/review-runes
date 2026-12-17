---
name: review-diff
description: Walk a diff in Review Runes.
---

Invoke `/review-diff-view` with the requested base. Read `git diff <base>...HEAD`
and choose questions worth exploring, not a coverage target. Delegate
independent analysis when useful, e.g. ask a subagent to trace the old
signing rule at the merge base while you trace HEAD. Link to exact HEAD
statements. Share the URL and suggest a first click.

Worked examples from CCF #9001. Adapt them to the actual code.

### Behaviour diff: Does holding the key still suffice?

Draw shared context once. Highlight the changed rule and its consequence
inside the diagram. Use words as well as colour.

```dot
digraph {
  held [label="Signer holds an ML-DSA key" file="src/node/node_state.h" line=3343]
  subgraph cluster_removed {
    label="Removed"; color=red
    old [label="Key alone sufficed" file="src/node/history.h" line=473]
  }
  subgraph cluster_added {
    label="Added"; color=green
    check [label="Check identity in\nthe signed prefix" file="src/node/history.h" line=418]
    skip [label="Inactive key:\nclassical only" file="src/node/history.h" line=473]
    check -> skip [label="PQ absent"]
  }
  sign [label="Include ML-DSA" file="src/node/history.h" line=475]
  held -> old -> sign
  held -> check
  check -> sign [label="matching PQ"]
}
```

### Behaviour flow: What enables the first dual signature?

```dot
digraph {
  vote [label="Apply approved activation" file="samples/constitutions/default/actions.js" line=1837]
  stage [label="Stage the public identity" file="src/node/internal_tables_access.h" line=535]
  hold [label="Hold the private key locally\nStill classical only" file="src/node/node_state.h" line=3343]
  hook [label="Record the active identity\nat this ledger version" file="src/node/history.h" line=670]
  sign [label="Add ML-DSA alongside\nthe classical signature" file="src/node/history.h" line=475]
  vote -> stage -> hold
  hold -> hook [label="transaction applies"]
  hook -> sign [label="next signature"]
}
```

### State machine: What survives live activation and rollback?

Show the whole machine for the behaviour, including retries, exits and
states that look alike but allow different next steps.

```dot
digraph {
  start [label="Classical only\nNo PQ key" file="src/node/node_state.h" line=1801]
  held [label="Classical only\nPending key retained" file="src/node/node_state.h" line=3343]
  active [label="Dual signing\nLocally active" file="src/node/history.h" line=473]
  final [label="Dual signing\nPending key now committed" file="src/node/identity.h" line=229]
  start -> held [label="prepare key"]
  held -> held [label="retry reuses key"]
  held -> active [label="apply\nidentity"]
  active -> held [label="roll back\npast write"]
  active -> final [label="global commit"]
}
```
