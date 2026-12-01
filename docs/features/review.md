---
title: "Review mode and git"
description: "Diffs, line comments, staging, commits and type checks."
sidebar_position: 10
---

# Review mode and git

Review mode shows what changed in a WorkDesk's branches and keeps line comments you can hand to Claude.

## Open it

The review button among the new-tab buttons (or *Open Review* in ⌘P) adds a **Review** tab after the first tab. It is a tab like the others (drag it, `Ctrl+Tab` reaches it, × closes it). While it is on screen it replaces the tab content with a whole view, and another tab brings its content back while Review keeps its state. Whether it is open is remembered per WorkDesk.

## The view

- **Left:** the branch switcher, **Since base** (the files changed against a base branch, with comments) and **Working tree** (stage, commit, type problems).
- **Right:** the diff of the clicked file at full width, with its line comments. It is side by side; *Inline* makes it one column.
- **Progress:** *Previous* / *Next* step through the changed files. Each file has a *reviewed* tick, counted as `n/N reviewed`. *Reviewed ✓ & next* ticks the shown file and goes to the next one not ticked. Ticks are kept on this machine per WorkDesk, branch folder and base.
- **Open in editor** (in the diff) and *Open comments file* open the file in a File tab.

### Since base

Pick a base branch per branch folder (remembered per WorkDesk and folder), or, in the *Since* box under it, one of the newest commits of the branch (hash and title): the review then shows only what changed after that commit. The list shows the files changed since `git merge-base <base> HEAD` (A / M / D / R plus untracked, single-child folder chains collapsed). A click opens the diff of the merge-base version against the working tree.

### Diff editor

*Diff against HEAD* in the tree's right-click menu, the *Diff* button in the file bar, or a click on a file in Review mode opens Monaco's diff editor: HEAD on the left, the working tree on the right. The right side can be edited in place: `⌘S` saves, a ● in the title shows unsaved changes, and closing the diff or showing another file asks first.

## Line comments

Click the gutter in the diff (right side) or in the editor (the 💬 button in the file bar; on by itself for a file that has comments) to add a comment under that line. You can edit and delete it, and **Resolve** it once it is addressed: it stays, struck through, as the record, and *Reopen* opens it again. Files with open comments show `💬 n` in the tree and the review list.

Comments live where the *Local Review* VS Code extension keeps them: `.review/comments.json` at the root of the branch folder. `/.review/` is added to the repository's `info/exclude`. Both tools show the same comments, and Claude can read the JSON (`workdesk review state`, and `workdesk review note <text>` adds a comment on the review as a whole). A resolved comment has `"resolved": true` and is `[x]` in `comments.md`; `workdesk review resolve <id>` ticks one off (the `desk-address-comments` skill does it after fixing a comment), `review reopen <id>` opens it again. The extension (0.0.4 and later) shows them as resolved, has *Resolve* / *Reopen* on each comment, and reads the file again when WorkDesk or Claude changes it.

The **Comments** tab lists all of them (open one in the diff, edit, delete, *Clear all*) and has *Copy as markdown* (one `## [ ] path:line` heading per comment, after a `Base \`branch\`` line). Only the branches in the branch scope are listed.

### Comments on GitHub and a Claude per comment

When the branch has an open pull request, the **Comments** tab reads its review threads (on opening, and with *Reload GitHub*):

- Each comment shows whether it is **only here** (a screen) or **on the pull request too** (two rings). It counts as on the pull request when it was sent from here, or when a thread you started is on the same path and line.
- A comment on the pull request shows its thread under it. When the first comment on GitHub has the same text as the one here, it is shown once, and editing it here changes it on GitHub too. Your own comments in the thread can be edited (*Save on GitHub*), and *+ Reply* adds a reply.
- A row shows the file name and line, then its folder, dimmed. ✓ (resolve) and the Claude button show on hover, the rest (Edit, Send to PR, Delete) is in ⋯ and on right-click. A comment with a Claude session shows what it does under its name, with a coloured dot.
- *Send to PR* puts a comment only here on the pull request, on its line. That works only for a line of the pull request's diff.
- Threads that belong to no comment here (answers and comments of others) are listed after the comments, with *+ Reply* as well.
- Everything sent, replied or added goes into **your pending review** (shown as *draft*), which is made when there is none. Nobody sees it until you submit the review on GitHub. Edits of comments already submitted change them on GitHub at once.

**Claude** on a comment starts a Claude of its own for it, in a Tab of its own named after the file and line. It is told that one comment (with its GitHub conversation), not to commit, and to tick the comment off with `workdesk review resolve <id>` when done. The session is shown in a third column, right of the diff (*Hide* only hides it). A click on a comment shows its session again, and the comment shows what its Claude does (works, waits for you, finished). **Address all with Claude** gives every open comment its Claude at once (one that has a session keeps it). They all work in the same Branch folder, side by side, so two of them can touch the same file.

Right-click a line in the editor or the diff → *Copy Relative Path* copies `path:line` of that line (*Copy Path* is the full path).

## Working tree

Per branch: the staged and unstaged files (`+` / `−` per file, *Stage all* / *Unstage all*), a commit message box and *Commit* (`⌘Enter`). A commit runs `git commit -m` with **your** git configuration, so signing and hooks work as in a terminal. If signing fails (a locked gpg-agent), git's own error is shown and nothing is committed. There is no push, amend or force operation.

## Type problems

*Check types* under *Working tree* runs the project's own `tsc --noEmit` (its `tsconfig.json` and installed TypeScript) and shows a red count on the files, folders and the branch's row, plus a list to click through. It runs on request only. ESLint is not run, since it needs the project's configuration and plugins.
