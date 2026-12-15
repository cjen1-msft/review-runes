# Semantic Views

Open **Semantic Views** in the Activity Bar. Save a diagram as
`.vscode/semantic-views/Activation.svg` in the first workspace folder.
The filename becomes the selector label. Changes refresh on save.

```svg
<svg xmlns="http://www.w3.org/2000/svg" width="300" height="90" data-open="review">
  <g data-file="src/service.cpp" data-line="42">
    <rect x="5" y="5" width="280" height="36" rx="6" fill="#254562"/>
    <text x="15" y="28" fill="white">Activate service</text>
  </g>
  <text x="15" y="70" fill="currentColor" data-open="source"
        data-file="src/service.h" data-line="12">See declaration</text>
</svg>
```

Click or press Enter on a `data-file` element. `data-line` defaults to 1.
`data-open` inherits from the nearest ancestor and defaults to `source`.
`review` opens Review Staging's remaining diff at the target line (currently
for #9001). Neither action marks anything reviewed. Use static SVG shapes,
text and presentation attributes, not scripts, CSS, external links or HTML.
The viewer scrolls in both directions at the diagram's natural size.

Existing `.vscode/semantic-views.json` walkthroughs also support `"open": "review"`
or `"open": "source"` on each view or individual step.

```json
[
  {
    "title": "Opening a walkthrough",
    "summary": "Where does the sidebar get its data?",
    "layout": "flow",
    "steps": [
      {"label": "Register the sidebar", "file": "semantic-views/extension.js", "line": 6},
      {"label": "Watch for changes", "edge": true, "file": "semantic-views/extension.js", "line": 15}
    ]
  }
]
```

Use workspace-relative paths and one-based lines. `note` adds an explanation
to a step. The default `flow` displays a linear diagram with optional clickable
transitions (`edge: true`). Use `list` for independent reading points.
