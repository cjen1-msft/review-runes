# Semantic Views

1. In the first folder of your VS Code workspace, create `.vscode/semantic-views/`.
2. Save the example below as `.vscode/semantic-views/Example.svg`.
3. Open **Semantic Views** in the Activity Bar and select **Example**.

```svg
<svg xmlns="http://www.w3.org/2000/svg" width="200" height="60">
  <rect x="5" y="5" width="190" height="50" rx="6" fill="#254562"/>
  <text x="20" y="35" fill="white">Hello, SVG</text>
</svg>
```

Each `.svg` file directly in that directory appears under its filename without
the extension. The sidebar refreshes on save. Scroll horizontally or vertically
to see diagrams larger than the sidebar.

## Supported SVG

Use valid XML with the SVG namespace shown above. The viewer supports:

- Structure: `svg`, `g`, `title`, `desc`, `defs`
- Shapes and text: `path`, `rect`, `circle`, `ellipse`, `line`, `polyline`, `polygon`, `text`, `tspan`
- Graphics: `marker`, `linearGradient`, `radialGradient`, `stop`, `clipPath`, `mask`, `pattern`

Use presentation attributes such as `fill`, `stroke` and `font-size`.
The viewer removes unsupported elements and their contents, including
`style`, `script`, `foreignObject`, `image` and `use`. It also strips
inline styles, event handlers and `href` attributes.

## Optional file links

Add `data-file="README.md" data-line="3"` to a shape, text element or group.
Use a path relative to the first workspace folder. Line numbers start at 1
and default to 1. Click the element or focus it and press Enter to open the file.
