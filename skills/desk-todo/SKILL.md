---
name: desk-todo
description: Keep the Todos of this WorkDesk: list, add, resolve, reopen, and tick off the next step of a pull request's checklist. Use when the user says "add a todo", "tick off X", "what's left here", "what's next".
---

- `node "$WORKDESK_CLI" todo list` (ids, titles, resolved; a step of a pull request's checklist has its `pr`)
- `todo next`: the first open Todo of the checklist (`null` when none is open)
- `todo add "<title>"`, `todo done <id>`, `todo done next`, `todo reopen <id>`

Each pull request in the WorkDesk has a checklist of steps (Run the Claude review #N, Go through Claude's comments #N, Self review #N, then Approve #N or Ready for review #N). Approve, Ready for review and everything of a merged or closed pull request are ticked by the app itself when GitHub says so.

When you finish a piece of work the user asked for that is the next step (for example the Claude review of #N), offer to tick it with `todo done next`; when you notice follow-up work, offer to add a Todo rather than doing it unasked.
