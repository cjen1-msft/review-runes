---
name: explain-code
description: Use when asked to explain how code works or what changed in a diff. Create a guided walkthrough.
---

1. **Draft immediately.** Trace the reader's question from trigger to result.
   Include the hook or condition that enables the result. For a change, skim
   `git diff --merge-base <base>` and contrast old and new behaviour.
   Use `/explain-code-view` for the viewer and diagram format.
   Link short labels to saved working-tree statements. Aim for a usable link
   in under a minute; start with one diagram rather than delay for coverage.
2. **Share before reviewing.** As soon as the first diagram is live, send
   the URL, diagram title and suggested first click in a progress message.
   Tell the user they can start now. Continue without waiting for a reply.
3. **Improve in place.** Only after sharing the link, invoke `/user-story-review`
   on the rendered diagrams. Can readers explain what changed, follow the
   arrows and reach the code that proves it? Delegate independent analysis
   as useful. Revise the same DOT files so improvements hot-reload at the
   shared URL. Leave review marks untouched.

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
