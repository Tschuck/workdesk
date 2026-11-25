import { createTodo } from './todos'
import type { Todo, WorkDesk } from './types'

/** The steps of every Pull Request's checklist before the last one, until changed in Settings → Templates. */
export const DEFAULT_PR_STEPS = ['Run the Claude review', "Go through Claude's comments", 'Self review']

/** The checklist of a Pull Request: `titles`, then Approve (one you review) or Ready for review (your own). */
export function prSteps(pr: string, role: 'review' | 'mine', deskId: string, newId: () => string, now: number, titles: readonly string[] = DEFAULT_PR_STEPS): Todo[] {
  const number = pr.slice(pr.lastIndexOf('#'))
  const todo = (title: string) => ({ ...createTodo(newId(), { title: `${title} ${number}`, list: 'today' }, now), deskId, pr })
  return [...titles.map(todo), role === 'review' ? { ...todo('Approve'), step: 'approve' as const } : { ...todo('Ready for review'), step: 'ready' as const }]
}

/**
 * The steps of the Pull Requests of a WorkDesk that have none in it yet. One without a role is one you review when the WorkDesk reviews it,
 * else your own.
 */
export function missingPrSteps(desk: WorkDesk, todos: readonly Todo[], newId: () => string, now: number, titles: readonly string[] = DEFAULT_PR_STEPS): Todo[] {
  const have = new Set(todos.flatMap((t) => (t.deskId === desk.id && t.pr) || []))
  const reviewed = new Set((desk.reviews ?? []).map((r) => `${r.owner}/${r.repo}#${r.number}`))
  return (desk.items ?? [])
    .filter((i) => i.kind === 'pr' && !have.has(i.id))
    .flatMap((i) => prSteps(i.id, i.role ?? (reviewed.has(i.id) ? 'review' : 'mine'), desk.id, newId, now, titles))
}

/** What the watch of a Pull Request read; `wasDraft` is what it read the round before (none: not read since the app started). */
export interface PrNow {
  state: 'open' | 'merged' | 'closed'
  draft: boolean
  wasDraft?: boolean
  myReview?: 'APPROVED' | 'CHANGES_REQUESTED' | 'COMMENTED'
  /** you are asked to review again, or the author answered your comments */
  again: boolean
}

/**
 * The steps of a Pull Request follow GitHub: all are over once it is merged or closed, Approve once you approved (and nobody asks again),
 * Ready for review once it left draft. Asked again after every step was done, a Pull Request you review gets Review again and Approve.
 * A Pull Request without steps in the WorkDesk is left alone. `todos` comes back as it was when nothing changed.
 */
export function followPr(todos: readonly Todo[], deskId: string, pr: string, now: PrNow, at: number, newId: () => string): { todos: readonly Todo[]; added: Todo[] } {
  const steps = todos.filter((t) => t.deskId === deskId && t.pr === pr)
  if (steps.length === 0) return { todos, added: [] }
  const over = (t: Todo) =>
    now.state !== 'open' || (t.step === 'approve' && now.myReview === 'APPROVED' && !now.again) || (t.step === 'ready' && now.wasDraft === true && !now.draft)
  const done = new Set(steps.filter((t) => !t.resolved && over(t)).map((t) => t.id))
  const next = done.size === 0 ? todos : todos.map((t) => (done.has(t.id) ? { ...t, resolved: true, resolvedAt: at } : t))
  const allDone = steps.every((t) => t.resolved || done.has(t.id))
  const reviewed = steps.some((t) => t.step === 'approve')
  if (now.state !== 'open' || !now.again || !allDone || !reviewed) return { todos: next, added: [] }
  const number = pr.slice(pr.lastIndexOf('#'))
  const added = [
    { ...createTodo(newId(), { title: `Review again ${number}`, list: 'today' }, at), deskId, pr },
    { ...createTodo(newId(), { title: `Approve ${number}`, list: 'today' }, at), deskId, pr, step: 'approve' as const }
  ]
  return { todos: [...next, ...added], added }
}
