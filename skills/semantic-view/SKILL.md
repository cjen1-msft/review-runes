---
name: semantic-view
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

```svg
<svg xmlns="http://www.w3.org/2000/svg" width="260" height="300" data-open="source">
  <g data-file="src/service.cpp" data-line="42">
    <rect x="6" y="6" width="248" height="54" rx="6" fill="#254562"/>
    <text x="18" y="38" fill="white" font-size="14">Activate service</text>
  </g>
</svg>
```

Put `data-file` (workspace-relative) and `data-line` (one-based) on a group
so the full shape is clickable. Set `data-open` on the root; the nearest
override wins. `source` opens the file. `review` opens Review Staging's
remaining diff; use it only for files in the active review. Both target
the new side's line numbers. Neither marks changes reviewed.

**One destination per file per diagram.** Different files can use different
modes. Every occurrence of the same file, including context links, must
resolve to the same mode. A different diagram can choose differently.

Check the actual checkout for each anchor. From the workspace root run
`python3 <skill-directory>/check.py ".vscode/semantic-views/<Title>.svg"`.
Report the selector title and location.
