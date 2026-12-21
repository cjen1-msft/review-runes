# Code flow or call graph

**How does it happen?** Follow one trigger to an observable result. Use
actions for nodes. Include the hook or guard that enables the result.
Label asynchronous handoffs so the reader knows what resumes the work.

Example: what enables the first dual signature? Adapt the links to the checkout.

```dot
digraph {
  vote [label="Apply activation" file="samples/constitutions/default/actions.js" line=1837]
  stage [label="Stage public identity" file="src/node/internal_tables_access.h" line=535]
  hold [label="Hold private key\nStill classical only" file="src/node/node_state.h" line=3343]
  hook [label="Record active identity" file="src/node/history.h" line=670]
  sign [label="Add ML-DSA signature" file="src/node/history.h" line=475]
  vote -> stage -> hold
  hold -> hook [label="transaction applies"]
  hook -> sign [label="next signature"]
}
```

**Who calls whom?** Use functions for nodes, caller to callee for edges.
Show sibling calls branching from their caller. If `run` calls `load` then
`save`, draw `run -> load` and `run -> save`, not `load -> save`.

**Check:** Read every arrow as "then" for a flow or "calls" for a call
graph. Verify the handoff or call site in the code.
