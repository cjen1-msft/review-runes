# Review Runes

Follow a change across files and keep track of what you still need to
review. Use the browser view or either VS Code extension independently.

- [Semantic Views](semantic-views/) turns SVG diagrams into clickable
  walkthroughs. Select a node to open the relevant source or diff.
- [Review Staging](review-staging/) lets you mark lines, hunks, or files as
  reviewed without touching your Git staging area.

## Browser

For Copilot, link [explain-code](skills/explain-code/) and
[explain-code-view](skills/explain-code-view/) into `~/.copilot/skills/`
without moving them out of this checkout. `/explain-code origin/main` creates
a guided walkthrough; `/explain-code-view origin/main`
just opens the page. Both use Bash, tmux, curl, flock, Node.js 22+ and Git.
The first launch installs dependencies into the user state directory.
The page keeps its URL when the viewer restarts. After an update, run
`skills/explain-code-view/open --restart origin/main` in the worktree and reload.

From this repository, with Node.js 22+ and Git:

```sh
cd review-view
npm ci
npm start -- /path/to/worktree origin/main
```

Open the printed loopback URL. Omit the base ref to use the worktree's
`.vscode/review.json`. This is a standalone browser view, not a registered
Copilot canvas. For a remote checkout, forward the port over SSH and keep
the URL path. The server and Git state stay on the checkout machine.

In **Files**, names navigate and checkboxes review whole files. In the
diff, hover a change for its gutter checkmark or click or drag line numbers first
to review just those lines. [Browser review stories](review-view/USER-STORIES.md)
cover navigation, partial review and reopening.

Diagram links can also open read-only source at HEAD. Diagrams reload on save.
Refresh picks up new commits and marks from other windows without replaying stale selections.

For the Git and browser checks, run `npm test` in `review-view` after
`npx playwright install chromium` or with `CHROMIUM_PATH` set to a local
Chromium executable.

From `review-view`, run `REVIEW_RUNES_DIFF=difftastic node benchmark-marks.js`
with `difft` on PATH (or use `REVIEW_RUNES_DIFF=git`). It times five review
and reopen cycles after warmup in a temporary checkout, reporting click-to-frame
and PUT duration separately. Pass a positive run count to override five.

## VS Code

Open a Git worktree root as the first folder in a trusted workspace.
Create `.vscode/review.json` with `{"base":"origin/main"}` (or another
locally available branch, tag or commit). Source Control shows committed
changes from the merge base to HEAD, like `git diff origin/main...HEAD`.
Uncommitted edits are excluded.

Saving the file starts or reloads the review. VS Code's Git extension tracks
commits and branch switches. Without it, resave the config to refresh.
Remove the file to stop; recreating it resumes the review.

## Progress

Both clients use a local Git ref under `refs/review-runes/`, keyed by branch
and configured base ref (by commit for detached HEAD). Checkpoints are shared
by worktrees of this clone, not backed up or synced to other clones. Neither
the working tree nor the staging area changes.

Remaining changes compare the reviewed tree directly to HEAD. When the merge
base changes, Git carries independent marks forward with a three-way merge
(`git merge-tree --merge-base`). Conflicting files reopen. Files that leave
the diff lose their marks.

The [sem-review skill](skills/sem-review/SKILL.md) shows agents how to
create diagrams in `.vscode/semantic-views/`. Following a link never marks
code as reviewed. Source-only diagrams in VS Code need no review config.

[MIT License](LICENSE)
