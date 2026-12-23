---
name: explain-code-view
description: Open or reuse the Review Runes viewer, describe its controls, or look up the diagram and linking format.
---

Run `bash <skill-dir>/open [base-ref]` in the checkout to start or reuse
the viewer. Return the printed URL. Opening a diff does not require a
diagram. Never mark changes reviewed.

To load a newly deployed version, run `open --restart [base-ref]` with the same
base ref, then reload the page. The URL stays the same unless another process
has taken its port.

The diff includes saved edits to tracked files. The header selector switches
between Difftastic for structural explanations and Git for the full text diff.
Both show the same review checkpoint. The Diagrams pane reads
local DOT files from the worktree.
Save `.vscode/semantic-views/<title>.dot` at the worktree root. Reuse your
title on edits; preserve others. Don't stage. Diagrams hot-reload.

```dot
digraph {
  a [label="Read settings" file="src/a.cpp" line=12]
  b [label="Validate" file="src/b.cpp" line=42]
  a -> b [label="loaded"]
}
```

Clicks open the diff at a repo-relative file and one-based working-tree line.
For a deletion, use its merge-base line: `before [file="src/a.cpp" line=12 side="old"]`.
Add `open="source"` for unchanged files.

For a narrow sidebar, `a -> b [style=invis]` places `b` below `a`
without drawing a transition. A dashed arrow is still visible.

For a guided explanation, use `/explain-code`.
