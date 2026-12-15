# Semantic Views

Open **Semantic Views** in the Activity Bar. The selector lists walkthroughs
from `.vscode/semantic-views.json` in the first workspace folder. Save changes
to refresh the sidebar. Clicking a step opens source, never marks it reviewed.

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
