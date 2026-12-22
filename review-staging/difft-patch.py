"""Run in a Git checkout: python3 difft-patch.py BASE HEAD > changes.patch

Git supplies both files to --driver. Exported patches keep byte-exact
context; the viewer can use the new indentation on unchanged rows.
"""
import difflib
import json
import os
from pathlib import Path
import shlex
import subprocess
import sys


def lines(blob):
    *complete, tail = blob.split(b"\n")
    return [line + b"\n" for line in complete] + ([tail] if tail else [])


class Alignment(difflib.SequenceMatcher):
    def __init__(self, old, new, result, viewer):
        super().__init__(None, old, new)
        # Difftastic can align changed rows, including identical braces.
        changed = {"lhs": set(), "rhs": set()}
        for chunk in result["chunks"]:
            for row in chunk:
                for side, line in row.items():
                    if line and line["changes"]:
                        changed[side].add(line["line_number"])
        self.blocks = []
        x = y = 0
        for i, j in result["aligned_lines"]:
            if i is None or j is None or not (x <= i < len(old) and y <= j < len(new)):
                continue
            if i in changed["lhs"] or j in changed["rhs"]:
                continue
            if old[i] != new[j] and not (viewer and old[i].lstrip(b" \t") == new[j].lstrip(b" \t")):
                continue
            if self.blocks and (i, j) == (x, y):
                a, b, n = self.blocks.pop()
                self.blocks.append((a, b, n+1))
            else:
                self.blocks.append((i, j, 1))
            x, y = i+1, j+1
        self.blocks.append((len(old), len(new), 0))

    def get_matching_blocks(self):
        return self.blocks


def patch(name, left, right, context):
    result = json.loads(subprocess.check_output(
        ["difft", "--display=json", left, right], env={**os.environ, "DFT_UNSTABLE": "yes"}))
    if not result.get("aligned_lines") or result.get("language") == "Text":
        return None
    old, new = lines(left.read_bytes()), lines(right.read_bytes())
    output = bytearray(f"diff --git a/{name} b/{name}\n--- a/{name}\n+++ b/{name}\n".encode())
    alignment = Alignment(old, new, result, os.getenv("REVIEW_RUNES_VIEWER") == "1")
    for group in alignment.get_grouped_opcodes(context):
        _, a, _, b, _ = group[0]
        _, _, x, _, y = group[-1]
        output.extend(f"@@ -{a+int(x>a)},{x-a} +{b+int(y>b)},{y-b} @@\n".encode())
        for kind, i, j, k, l in group:
            for prefix, rows in ([(b" ", new[k:l])] if kind == "equal" else
                                 [(b"-", old[i:j]), (b"+", new[k:l])]):
                for row in rows:
                    output.extend(prefix + row)
                    if not row.endswith(b"\n"):
                        output.extend(b"\n\\ No newline at end of file\n")
    return output


def diff(base, head, context, paths, external):
    args = ["git", "--no-pager", "--literal-pathspecs", "diff", "--no-renames",
            "--no-color", "--no-textconv", "--inter-hunk-context=0",
            *([] if os.getenv("REVIEW_RUNES_DIFF") == "difftastic" else ["--binary"]),
            "--src-prefix=a/", "--dst-prefix=b/", f"-U{context}",
            "--ext-diff" if external else "--no-ext-diff",
            "--end-of-options", base, head, "--", *paths]
    env = os.environ.copy()
    if external:
        env["GIT_EXTERNAL_DIFF"] = shlex.join(
            [sys.executable, str(Path(__file__).resolve()), "--driver", base, head, context])
    subprocess.run(args, env=env, check=True)


def driver(base, head, context, name, left, old_id, old_mode, right, new_id, new_mode):
    if (old_mode == new_mode and old_mode in ("100644", "100755")
            and name.isprintable() and '"' not in name and "\\" not in name):
        output = patch(name, Path(left), Path(right), int(context))
        if output:
            sys.stdout.buffer.write(output)
            return
    diff(base, head, context, [name], False)


if __name__ == "__main__":
    if sys.argv[1] == "--driver":
        driver(*sys.argv[2:])
    else:
        base, head, *args = sys.argv[1:]
        diff(base, head, args[0] if args else "3", args[1:], True)
