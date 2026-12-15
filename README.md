# Review Runes

Two independent VS Code extensions for following a change across files and
keeping track of what you still need to review.

- [Semantic Views](semantic-views/) turns SVG diagrams into clickable
  walkthroughs. Select a node to open the relevant source or diff.
- [Review Staging](review-staging/) lets you mark lines, hunks, or files as
  reviewed without touching your Git staging area.

## Start a review

Open a Git worktree root as the first folder in a trusted workspace.
Create `.vscode/review.json` with `{"base":"origin/main"}` (or another
locally available branch, tag or commit). Source Control shows committed
changes from the merge base to HEAD, like `git diff origin/main...HEAD`.
Uncommitted edits are excluded.

Saving the file starts or reloads the review. VS Code's Git extension tracks
commits and branch switches. Without it, resave the config to refresh.
Remove the file to stop; recreating it resumes the review.

Progress lives in a separate index and JSON metadata under the worktree's
Git directory, keyed by branch and configured base ref (by commit for detached
HEAD). New commits are compared against the content already reviewed, including
partial hunks. Files that leave the diff or whose merge-base content changes
lose their marks. No config is needed for source-only diagrams.

The [sem-review skill](skills/sem-review/SKILL.md) shows agents how to
create diagrams in `.vscode/semantic-views/`. Following a link never marks
code as reviewed.

[MIT License](LICENSE)
