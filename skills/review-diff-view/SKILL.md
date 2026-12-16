---
name: review-diff-view
description: Use when asked to show how code or a change works. Create a clickable walkthrough. Also opens diffs.
---

For "show me how X works", trace one narrow path in HEAD from trigger
to result. Skip plumbing and side effects, not the hook or condition
that enables the result. Link short labels to statements, not error text.
Save `.vscode/semantic-views/<title>.dot` at the worktree root. Reuse your
title on edits; preserve others. Don't stage. Diagrams hot-reload.

```dot
digraph {
  a [label="Read settings" file="src/a.cpp" line=12]
  b [label="Validate" file="src/b.cpp" line=42]
  a -> b [label="loaded"]
}
```

Clicks open the diff at a repo-relative file and one-based HEAD line.
Add `open="source"` for unchanged files.

For red/green comparisons replace `label` on nodes with `before="Reject"
after="Queue"`. No edges gives rows. Edges draw both graphs unless scoped:
`b -> a [side=after label="retry"]`. Omit absent sides on nodes.

Run `bash <skill-dir>/open [base-ref]` in the checkout to start or reuse
the viewer. For open-only requests skip diagram creation. Never mark reviews.
Return the printed URL, the key insight and where to click in Diagrams.
