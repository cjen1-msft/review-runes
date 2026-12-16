# Browser review

**Objective:** Follow a walkthrough or inspect the branch independently, without
losing your place when you record progress. The diagram explains; the reviewer
decides what counts as read.

### Find a file

I know a path or a step in the explanation. In **Files**, I expand a folder and
click a filename to jump to its changes. In **Diagrams**, a step takes me to
the linked line or read-only source. The full diff shows all changed files;
unchanged lines are folded. I can expand a gap myself. A jump opens only the
context it needs. Neither action records a review.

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
In **Full diff**, I can tell which additions and deletions I’ve reviewed
from the checks beside their line numbers, without hovering or changing
progress. **Remaining** isolates what I still need to read.
