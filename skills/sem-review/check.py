"""Check a Semantic Views diagram from its workspace root."""
import sys
import xml.etree.ElementTree as ET
from pathlib import Path


def check(diagram):
    root = ET.parse(diagram).getroot()
    if root.tag != "{http://www.w3.org/2000/svg}svg":
        raise ValueError("Expected an SVG root with the SVG namespace")
    if float(root.get("width")) >= float(root.get("height")):
        raise ValueError("Use a vertical canvas with numeric pixel dimensions")
    modes = {}
    workspace = Path.cwd()

    def visit(node, inherited):
        mode = node.get("data-open", inherited)
        if mode not in ("source", "review"):
            raise ValueError(f"Unknown destination: {mode}")
        if "data-file" in node.attrib:
            name = Path(node.get("data-file"))
            file = name.resolve()
            if name.is_absolute() or not file.is_relative_to(workspace):
                raise ValueError(f"Expected workspace-relative file: {name}")
            if modes.setdefault(file, mode) != mode:
                raise ValueError(f"Mixed source and review links: {name}")
            line = int(node.get("data-line", "1"))
            if not 1 <= line <= len(file.read_bytes().splitlines()):
                raise ValueError(f"Invalid line: {name}:{line}")
        for child in node:
            visit(child, mode)

    visit(root, "source")
    if not modes:
        raise ValueError("No code links")


if __name__ == "__main__":
    check(sys.argv[1])
