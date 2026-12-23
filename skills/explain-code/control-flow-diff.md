# Control flow diff

Use this when steps moved, split or changed order, especially across
functions. If only a rule or outcome changed, use a [behaviour diff](diff.md).

Follow one trigger through both versions, Before on the left and Now on the
right. First say in a sentence what moved or changed. The shape should tell
the reader that before they read a single box.

Then read the diff for what now *behaves* differently, not just what moved:
what is checked or trusted, what is stored, who gets handled, when it stops
early. The diagram should show each of these. It needn't account for every
changed line; renames and plumbing can go.

## What makes it work

- **Position shows what is the same.** A step that survives sits on the same
  row in both columns, in the same words. The eye can then skip it.
- **Gaps show what is different.** New work sits beside empty space. Work that
  moved leaves a gap where it used to be. Pair steps because they are the same
  step, not because they look alike or would fill a hole. Sharing a row says
  two steps match, so if unrelated ones land together, move one with a spacer
  and add another in the other column to keep later rows aligned.
- **Colour shows what happened.** Removed, added, and moved or changed each
  get a colour; unchanged steps get none. Outline added functions too.
  Untouched code can still behave differently because of what now reaches it.
  That counts as changed, and the two labels should say how they differ.
- **Frames show who is in control.** Each frame is one stretch inside one
  function. Follow control in on a call and out on a return, so the reader
  sees where work lives as well as when it runs.
- **Each side stands alone.** Either column, read top to bottom, is a true
  account of that version in plain words, for someone who hasn't read the
  code. Prefer more boxes to denser ones; a long diagram that needs scrolling
  is fine. Give each decision and each effect its own box, and draw both ways
  out of a decision. A branch flattened into a sequence hides who skips what.
  An early exit that didn't change can stay inside its box ("If not, return
  false"). Say why a step matters when its name doesn't.

These serve the comparison. Depart from one when the change reads better
without it.

## Example

A quota check moves out of `store_file` to before the upload is read.

```dot
digraph {
  before [label="BEFORE\nRed: removed\nAmber: moved or changed"]
  subgraph cluster_b1 {
    label="save_upload"
    b_open [label="Upload open?\nIf not, return false\n(old line 10)" file="src/upload.py" line=10]
    gap1 [label=" " color="transparent" fillcolor="transparent" fontcolor="transparent"]
    b_read [label="Read the body\n(old line 12)" file="src/upload.py" line=15]
  }
  subgraph cluster_b2 {
    label="store_file"
    b_quota [label="Over quota?\nIf so, return false" file="src/upload.py" line=31 side="old" color="#8a5a0a" fillcolor="#8a5a0a" fontcolor="white"]
    b_write [label="Write the file\n(old line 33)" file="src/upload.py" line=34]
  }
  now [label="NOW\nGreen: added\nAmber: moved or changed"]
  subgraph cluster_n1 {
    label="save_upload"
    n_open [label="Upload open?\nIf not, return false" file="src/upload.py" line=10]
    n_quota [label="Over quota?\nIf so, return false" file="src/upload.py" line=12 color="#8a5a0a" fillcolor="#8a5a0a" fontcolor="white"]
    n_read [label="Read the body" file="src/upload.py" line=15]
  }
  subgraph cluster_n2 {
    label="store_file"
    n_write [label="Write the file" file="src/upload.py" line=34]
  }
  before -> b_open [style=invis]
  b_open -> b_read
  b_read -> b_quota [label="call"]
  b_quota -> b_write
  now -> n_open [style=invis]
  n_open -> n_quota -> n_read
  n_read -> n_write [label="call"]

  // Invisible spacers hold the gaps open
  b_open -> gap1 -> b_read [style=invis]
  gap2 [label=" " color="transparent" fillcolor="transparent" fontcolor="transparent"]
  n_read -> gap2 -> n_write [style=invis]
}
```

**Links.** Go by the line, not the step. If the diff deletes or rewrites the
Before line, link it with `side="old"`. Otherwise link to today's line and
put the old number in the label. Old lines are read from the viewer's base,
so open it on the commit you call Before.

**Layout.** The viewer ignores `rank=same` and `minlen`, so hold gaps open
with invisible spacers, as above. Edges between the columns can make them swap
sides, and arrows back into an earlier frame scramble the order; start a
`(resumes)` frame instead. If an exit box pushes the next frame sideways, add
an invisible edge from it to that frame's first box. Labels wrap at about 27
characters in the default pane. `bash <skill-dir>/rows <file.dot>` prints which
steps share a row; check each pair really matches. It can't show wrapping or
crossed arrows, so look at the rendered diagram too if you have a browser.

**Reader question:** With the labels covered, what stayed the same, what is
new or gone, and did anything move? Then, reading the labels, what can happen
now that couldn't before, and what no longer can?
