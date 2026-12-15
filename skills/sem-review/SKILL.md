---
name: sem-review
description: Create or update a clickable SVG in the VS Code Semantic Views sidebar. Use when asked to render a semantic view or wire a diagram to code.
---

Write one static SVG directly to `.vscode/semantic-views/<Title>.svg` in the
first folder open in VS Code, on the same host as the checkout. The filename
is the selector label. Reuse it when revising a view. Saving refreshes the
sidebar; no manifest, server or build is needed. Keep diagrams local unless
asked to share them. Do not stage them or change ignore rules.

Design for a narrow sidebar: top to bottom, about 260 px wide, as tall as
needed. Set explicit width and height. Wrap text yourself with `tspan`.
Use static shapes, paths, groups, text and presentation attributes. No CSS,
HTML, scripts, external resources or `href` links.

For code walkthroughs, stack the label inside each clickable card: a
monospace `filename:line` header, a thin horizontal divider, then the
description. Use the basename from `data-file` and the actual `data-line`.
Keep the full width for prose rather than squeezing it into a second column.

For state machines, use matching rounded boxes for states and a thin,
labelled outline for a group. Keep forward arrows vertical and route loops
around the outside. Example: A → B → C → D → B, with A and B inside Setup.
Copy the style, not the topology. Replace the example labels and anchors.

```svg
<svg xmlns="http://www.w3.org/2000/svg" width="260" height="308"
     font-family="sans-serif" font-size="14" text-anchor="middle"
     fill="#254562" data-open="source">
  <defs>
    <marker id="arrow" markerWidth="6" markerHeight="6" refX="6" refY="3" orient="auto">
      <path d="M0 0L6 3L0 6Z" fill="#8496aa"/>
    </marker>
  </defs>
  <g>
    <rect x="8" y="8" width="204" height="148" rx="10" fill="none" stroke="#8496aa"/>
    <text x="24" y="28" text-anchor="start" font-size="12" fill="currentColor">Setup</text>
    <g data-file="src/machine.cpp" data-line="12">
      <rect x="24" y="40" width="172" height="40" rx="6"/>
      <text x="110" y="65" fill="white">A</text>
    </g>
    <g data-file="src/machine.cpp" data-line="24">
      <rect x="24" y="104" width="172" height="40" rx="6"/>
      <text x="110" y="129" fill="white">B</text>
    </g>
  </g>
  <g data-file="src/machine.cpp" data-line="36">
    <rect x="24" y="184" width="172" height="40" rx="6"/>
    <text x="110" y="209" fill="white">C</text>
  </g>
  <g data-file="src/machine.cpp" data-line="48">
    <rect x="24" y="248" width="172" height="40" rx="6"/>
    <text x="110" y="273" fill="white">D</text>
  </g>
  <g stroke="#8496aa" stroke-width="1.5" fill="none" marker-end="url(#arrow)">
    <path d="M110 80V104"/>
    <path d="M110 144V184"/>
    <path d="M110 224V248"/>
    <path d="M196 268H240V124H196"/>
  </g>
</svg>
```

Put `data-file` (workspace-relative) and `data-line` (one-based) on a group
so the full shape is clickable. Set `data-open` on the root; the nearest
override wins. Default to `data-open="source"` for ordinary walkthroughs.

**To start Review Staging** (e.g. `/sem-review review this branch against
origin/main`), use the Git worktree root as the first trusted VS Code folder.
Check the requested base resolves locally. Save `.vscode/review.json` there
with `{"base":"origin/main"}`, substituting the requested base. Reuse matching
config; don't replace a different base without confirmation. Keep it unstaged.
Saving triggers the Review group in Source Control; removing the file stops it.

Use `data-open="review"` for changed files in the active review
(`git diff --no-renames --name-only <base>...HEAD`). Anchor to committed HEAD
lines, not local edits. Use `source` for context. Opening a diff never marks
it reviewed. In the right pane, Ctrl+Alt+R marks a hunk or selected lines
in Unreviewed and reopens them in Reviewed. Use Source Control for whole files.
Progress follows new commits on the same branch and base ref. If Git
auto-refresh is unavailable, resave the config or reload the window.

**One destination per file per diagram.** Different files can use different
modes. Every occurrence of the same file, including context links, must
resolve to the same mode. A different diagram can choose differently.

Check the actual checkout for each anchor. From the workspace root run
`python3 <skill-directory>/check.py ".vscode/semantic-views/<Title>.svg"`.
Report the selector title and location.
