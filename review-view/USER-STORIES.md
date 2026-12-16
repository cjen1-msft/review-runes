# Browser review

**Objective:** Follow a walkthrough or inspect the branch independently, without
losing your place when you record progress. The diagram explains; the reviewer
decides what counts as read.

### Arrange my workspace

I can drag **Diagrams**, **Files** or the current filename onto another
tab strip to group them, or to a pane edge to split horizontally or
vertically. I drag the divider to resize. Opening a file reuses the
filename tab wherever I put it.

### Find a file

I know a path or a step in the explanation. In **Files**, I expand a folder and
click a filename to jump to its changes. In **Diagrams**, a step takes me to
the linked line or read-only source. I see one file at a time, with all
unchanged context visible. Long lines wrap to fit the pane without changing
line numbers. The minimap on the right shows additions,
deletions and my position. I can click or drag to move without marking anything.

### Explore a diagram

I can collapse a phase by clicking its heading, expand it again, or resize
the pane to reflow a DOT diagram. These actions leave
the diff alone. I can still choose a hand-drawn SVG in the same selector.

For browser walkthroughs, save `.dot` files beside SVGs in
`.vscode/semantic-views/` and click **Refresh**. Use `label` for text,
`file` and one-based `line` for links, and `open="source"` for context
instead of the default diff. Use separate, non-nested `cluster_` subgraphs
for collapsible phases. Review Runes supplies the styling.

```dot
digraph {
  subgraph cluster_setup {
    label="Setup"
    start [label="Read settings" file="src/start.cpp" line=12]
    check [label="Validate settings" file="src/start.cpp" line=25]
  }
  start -> check -> ready
}
```

For a behaviour comparison, use one node per row without edges or groups.
Click either side to open the change at the indicated HEAD line.

```dot
digraph {
  busy [before="Busy: reject request" after="Busy: queue request" file="src/start.cpp" line=42]
}
```

### Review part of a file

I want to accept one change and keep reading. I hover a changed line and click
the gutter checkmark for that change. For fewer lines, I click or drag the
line numbers first. Surrounding context is ignored. A replacement includes
both sides. I can reopen a change without losing my place or expanded context.
The file stays **Unreviewed** until nothing remains.

### Finish a file

I have read the rest. One click on the checkbox beside the filename reviews
the whole file. It moves below the divider to **Reviewed**, with its folder
path intact. Unchecking it reopens the whole file. I can still read the same
diff and pick the next file myself.

### Find out what I’ve reviewed

I’m returning to a review. In **Files**, a dash means partly reviewed;
completed files are under **Reviewed**. I click a filename, not its checkbox.
In the diff, I can tell which additions and deletions I’ve reviewed
from the checks beside their line numbers, without hovering or changing
progress.
