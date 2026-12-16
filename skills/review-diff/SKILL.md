---
name: review-diff
description: Walk a diff in Review Runes.
---

Invoke `/review-diff-view` first with the requested base. Work solo, under
a minute. Read `git diff <base>...HEAD` selectively. Explain a slice, not
the whole PR. Write unstaged `.vscode/semantic-views/<short title>.dot` files
at the worktree root. Reuse your titles on revisions; preserve other views.

Choose useful views. One `digraph { ... }` per file:

- Behaviour flow: trace one event from trigger to observable result.
  Group guards; spend clicks on what changes state and where it is read.
  Don't jump over the commit, hook or callback that enables the next step.
  `a [label="What happens and why" file="src/a.cpp" line=12]`
  Connect steps with `a -> b`. Use `open="source"` for unchanged files.
- State machine: isolate one reachable cycle, not test-only transitions.
  Name states by observable behaviour and retained data. Link each to
  its proof. Label arrows with short events and draw the return edge.
  What survived rollback? Return to that state, not necessarily startup.
- Behaviour diff: verify both versions under the same conditions.
  Distinguish preflight from later failures. For independent cases use rows:
  `a [before="Reject request" after="Queue request" file="src/a.cpp" line=42]`
  For flows or cycles connect these nodes. `a -> b` draws on both sides;
  `b -> a [side=after label="retry"]` only on green (`before` for red).
  Omit a node's `before` or `after` text if absent on that side.

Use short prose, not symbol names. Pick exact one-based statements with
`git grep -n ... HEAD -- <files>`; never link punctuation, comments or
nearby declarations. Share the URL and first click. Refresh loads new views.
