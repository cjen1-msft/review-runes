# State machine

Name states by what holds between events, not by functions. Distinguish
states that look alike but permit different next steps. Label transitions
with events or guards. Include reachable retries, rollbacks and exits for
the behaviour in question. Link to the code establishing each state.

Example: what survives live activation and rollback? Adapt the links to the checkout.

```dot
digraph {
  start [label="Classical only\nNo PQ key" file="src/node/node_state.h" line=1801]
  held [label="Classical only\nPending key retained" file="src/node/node_state.h" line=3343]
  active [label="Dual signing\nLocally active" file="src/node/history.h" line=473]
  final [label="Dual signing\nPending key committed" file="src/node/identity.h" line=229]
  start -> held [label="prepare key"]
  held -> held [label="retry reuses key"]
  held -> active [label="apply identity"]
  active -> held [label="roll back past write"]
  active -> final [label="global commit"]
}
```

**Check:** From each state, what can happen next? Trace a retry or rollback
if one exists. Every transition must be possible in the same version.
