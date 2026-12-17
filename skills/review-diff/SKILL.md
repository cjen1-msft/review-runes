---
name: review-diff
description: Walk a diff in Review Runes.
---

Invoke `/review-diff-view` first with the requested base. Work solo, under
a minute. Read `git diff <base>...HEAD` selectively. Explain a slice, not
the whole PR. Create diagrams for useful views:

- Behaviour flow: trace one event from trigger to observable result.
  Group guards; spend clicks on what changes state and where it is read.
  Don't jump over the commit, hook or callback that enables the next step.
- State machine: isolate one reachable cycle, not test-only transitions.
  Name states by observable behaviour and retained data. Link each to
  its proof. Label arrows with short events and draw the return edge.
  What survived rollback? Return to that state, not necessarily startup.
- Behaviour diff: verify both versions under the same conditions.
  Distinguish preflight from later failures. Draw each flow explicitly
  in a DOT cluster with distinct node IDs, e.g.
  `subgraph cluster_old { label="Before"; color=red; ... }`
  and a green `After` cluster.

Use short prose, not symbol names. Pick exact one-based statements with
`git grep -n ... HEAD -- <files>`; never link punctuation, comments or
nearby declarations. Share the URL and first click.
