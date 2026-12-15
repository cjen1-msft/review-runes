# Review Runes

Two independent VS Code extensions for following a change across files and
keeping track of what you still need to review.

- [Semantic Views](semantic-views/) turns SVG diagrams into clickable
  walkthroughs. Select a node to open the relevant source or diff.
- [Review Staging](review-staging/) lets you mark lines, hunks, or files as
  reviewed without touching your Git staging area. The prototype is currently
  tied to [CCF #9001](https://github.com/microsoft/CCF/pull/9001).

The [Semantic View skill](skills/semantic-view/SKILL.md) shows agents how to
create diagrams in `.vscode/semantic-views/`. Following a link never marks
code as reviewed.

[MIT License](LICENSE)
