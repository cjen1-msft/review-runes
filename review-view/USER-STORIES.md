# Browser review

**Objective:** Follow a walkthrough or inspect the branch independently, without
losing your place when you record progress. The diagram explains; the reviewer
decides what counts as read.

Press **Ctrl+F** (**Cmd+F** on Mac) from any pane to search the open diff
or source file, including offscreen lines and deletions. **Esc** closes search.

### Review before committing

The browser compares the merge base with saved working-tree contents, including
staged additions and unstaged edits or deletions. Untracked files stay out;
use `git add -N <file>` to include a new file without staging its contents.
Click **Refresh** after editing. A stale click cannot review new edits.
Marks show at once and save in the background. If a save fails, unsaved marks are withdrawn.
Committing the same content keeps marks without changing the staging area.

### Switch between a walkthrough and a final text review

Choose **Difftastic** in the header for structural grouping, then **Git**
to inspect every textual change, including indentation. Switching recomputes
the diff and Tracker counts for this tab without changing the review checkpoint.
Both views show the full branch comparison, including reviewed files.

From `review-view` with dependencies installed, run
`REVIEW_RUNES_DIFF=difftastic node server.js /path/to/checkout main`.
Requires Python 3 and `difft` on PATH. For Fleet's affine-gap behaviour use
`cjen1-msft/difftastic` at `c12db33`. Run `REVIEW_RUNES_DIFF=difftastic npm test`
to check that a replacement guard stays together. This uses Difftastic's
experimental JSON line pairs for both the display and checkpoint diffs.
The viewer shows aligned lines with their new indentation when only leading
spaces or tabs differ and neither side is marked changed. Explicit changes,
including matching braces, stay visible. Standalone patches retain exact
whitespace. Git handles missing alignments,
file creation, deletion and mode changes. If one partial diff groups lines
differently, the viewer reconstructs its marks from the other comparison
and checks the result against Git. Only when neither alignment works is
review limited to the whole file. The environment variable sets the initial
choice; without it the viewer starts in Git mode.

To generate a patch alone, run `python3 /path/to/review-staging/difft-patch.py BASE HEAD`
from the target repository root. No Git configuration changes are needed.

### Arrange my workspace

**Diagrams**, **Tracker** and **Files** share the left pane, with **Diagrams** selected
even when empty. The diff opens on the right.
I can drag any sidebar tab or the current filename onto another
tab strip to group them, or to a pane edge to split horizontally or
vertically. I drag the divider to resize. Opening a file reuses the
filename tab wherever I put it.

### Find a file

In **Files** and **Tracker**, branches connect siblings and end at the last
child of each folder. In **Files**, I click any tracked text file to read its
working-tree source, even if there are no changes. Browsing never marks a file
reviewed. In **Tracker**, I click a changed file to jump to its diff.
In **Diagrams**, a step takes me to
the linked line or read-only source. Within a file, a target up to two screens
outside the viewport or in its outer 10% lands 10% from the nearest edge.
Within the middle 80%, the line highlights without scrolling.
Clicking an already highlighted visible line’s link centres it.
More distant jumps and file switches centre the line where possible.
If I jump away while the previous link is still in the middle 80%, clicking
back restores my scroll position instead. The viewer remembers up to 16
locations across diffs and source files until I refresh.
I see one file at a time, with all
unchanged context visible. Long lines wrap to fit the pane without changing
line numbers. In both diffs and read-only source, when I scroll past a function’s
opening line, a sticky row shows that line and disappears once the
opening line is visible again or the last line of the function scrolls
behind the sticky row. The minimap on the right shows additions,
deletions and my position. I can click or drag to move without marking anything.

### Explore a diagram

I ask "Can you show me how activation works?" without naming a tool.
The agent creates a clickable diagram, starts or reuses the viewer and
returns a link with a short explanation and a first click. If I'm already
reading the diff, the diagram appears without disturbing my review.

I can resize the pane to reflow a DOT diagram without disturbing the diff. I can still choose a hand-drawn SVG in the same selector.

For browser walkthroughs, save `.dot` files beside SVGs in
`.vscode/semantic-views/`. Changes appear automatically. Use `label` for text,
`file` and one-based `line` for links, and `open="source"` for context
instead of the default diff. To highlight a deleted line, use its one-based
merge-base line number and `side="old"` (`data-side="old"` in SVG).
Use `cluster_` subgraphs to frame phases. Graphviz layout attributes such as
`rank=same` and `minlen` work as usual; the viewer sets fonts and box shapes. DOT `color`, `fillcolor` and `fontcolor` override
the viewer's theme for nodes, edges and clusters. Hand-drawn SVGs can use
inline `color`, `fill`, `stroke` and `stop-color` without enabling arbitrary CSS.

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

For comparisons, draw both paths explicitly with distinct node IDs.
Graphviz lays out the clusters. Click either path to open the indicated
HEAD line. To stack independent cases without implying a transition,
connect them with `[style=invis]`.

```dot
digraph {
  subgraph cluster_old {
    label="Before"; color=red
    once [label="Send once" file="src/start.cpp" line=12]
    stop [label="Give up" file="src/start.cpp" line=42]
    once -> stop [label="Busy"]
  }
  subgraph cluster_new {
    label="After"; color=green
    send [label="Send" file="src/start.cpp" line=12]
    wait [label="Wait" file="src/start.cpp" line=42]
    send -> wait [label="Busy"]
    wait -> send [label="Retry"]
  }
}
```

### Review part of a file

I want to accept one change and keep reading. I hover a changed line and click
the gutter checkmark for that change. For fewer lines, I click or drag the
line numbers first. A selection can span several hunks. The tick reviews
only pending changes; if all are reviewed, the arrow reopens them. Context
is ignored. Selecting added lines in a replacement leaves the deletion
and other additions untouched. Without a selection the tick covers the
whole change. Hovering a change outside the selection offers that change
instead. I keep my place.
The file stays **Unreviewed** until nothing remains.

### Finish a file

I have read the rest. One click on the checkbox beside the filename reviews
the whole file. It moves below the divider to **Reviewed**, with its folder
path intact. Unchecking it reopens the whole file. I can still read the same
diff and pick the next file myself.

Tracker rows show additions and deletions directly after the name, with the
checkbox at the far right. A folder ending in `/` totals the files shown under it. Its checkbox
reviews or reopens those files together, even when collapsed.

### Find out what I’ve reviewed

I’m returning to a review. In **Tracker**, a dash means partly reviewed;
completed files are under **Reviewed**. I click a filename, not its checkbox.
In the diff, I can tell which additions and deletions I’ve reviewed
from the checks beside their line numbers, without hovering or changing
progress.

New commits keep my checkpoint. If they edit lines I reviewed, only those lines
reopen. When the merge base moves, Git merges
reviewed changes onto it and reopens conflicted files. If the branch tip
is rewritten on the same base, the active review starts empty. The old
checkpoint remains in the private review history, separate from my index.
