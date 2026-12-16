---
name: review-diff
description: Walk a diff in Review Runes.
---

Invoke `/review-diff-view` first with the requested base. Work solo, under
a minute. Read `git diff <base>...HEAD` selectively. Explain a slice, not
the whole PR. Write unstaged `.vscode/semantic-views/<short title>.dot` files
at the worktree root. Reuse your titles on revisions; preserve other views.

Start with two views when useful. One `digraph { ... }` per file:

- Behaviour flow: trace one event from trigger to observable result.
  Group guards; spend clicks on what changes state and where it is read.
  Don't jump over the commit, hook or callback that enables the next step.
  `a [label="What happens and why" file="src/a.cpp" line=12]`
  Connect steps with `a -> b`. Use `open="source"` for unchanged files.
- Behaviour diff: verify both versions. Same input, different outcomes.
  Include the condition in each row. Omit unchanged cases and invented
  old behaviour. Distinguish preflight from later failures.
  One row per node, no edges:
  `a [before="Reject request" after="Queue request" file="src/a.cpp" line=42]`
  The view supplies red and green columns.

Use short prose, not symbol names. Pick exact one-based statements with
`git grep -n ... HEAD -- <files>`; never link punctuation, comments or
nearby declarations. Share the URL and first click. Refresh loads new views.
