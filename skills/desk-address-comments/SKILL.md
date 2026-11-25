---
name: desk-address-comments
description: Work through the review comments on this WorkDesk's branches, fix them and tick them off. Use for "fix my review comments", "address the comments", "check my comments".
---

1. For each branch: `node "$WORKDESK_CLI" review state [--root <project>]`; the `comments` list has id, file, line, text and `resolved: true` for the ones already ticked off. (They are kept in `.review/comments.json`; the Comments tab of Review and the Local Review extension in VS Code show the same file.)
2. Work on the open ones only. Fix one at a time, small commits, and tell the user what you changed per comment. If a comment is unclear or you disagree, ask instead of guessing, and leave it open.
3. Once a comment is addressed, tick it off: `node "$WORKDESK_CLI" review resolve <id> [--root <project>]`. It stays in the file as `[x]`; `review reopen <id>` opens it again.
4. Never edit `.review/comments.json` by hand and never delete comments; the user deletes them once they agree.
5. Run the project's tests before saying you are done.
