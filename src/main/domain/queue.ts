import { deskChecklist } from './desk-todos'
import { sidebarOrder } from './order'
import { isPostponed } from './postpone'
import { oldestOpenSignal } from './signal'
import type { Signal, Todo, WorkDesk } from './types'

/** One row of the Queue: what to do next in a WorkDesk, an open Signal (a question that came in) before its next step. */
export interface QueueRow {
  desk: WorkDesk
  signal?: Signal
  /** the first open Todo of its checklist */
  step?: Todo
  /** Claude works in it and asks nothing: it waits at the end */
  busy: boolean
  /** put back with Later */
  skipped: boolean
}

export interface QueueInput {
  /** the WorkDesks that can be cleared: nothing is left to do there but clearing */
  closable?: ReadonlySet<string>
  /** the WorkDesks where Claude is working */
  busy?: ReadonlySet<string>
  /** when each WorkDesk was put back with Later (ms since the epoch); a Signal after that brings it up again */
  skippedAt?: Readonly<Record<string, number>>
}

/**
 * The Queue: one row per WorkDesk that has something for you, in the order of the left panel, then the ones put back with Later (the
 * first put back first), then the ones Claude works in. Archived, postponed and clearable WorkDesks are left out.
 */
export function queue(desks: readonly WorkDesk[], todos: readonly Todo[], now: number, input: QueueInput = {}): QueueRow[] {
  const rows = sidebarOrder(desks, input.closable).flatMap(({ desk }): QueueRow[] => {
    if (desk.archived || input.closable?.has(desk.id) || isPostponed(desk, now)) return []
    const signal = oldestOpenSignal(desk)
    const step = deskChecklist(desk, todos).find((t) => !t.resolved)
    if (!signal && !step) return []
    const at = input.skippedAt?.[desk.id]
    return [{ desk, signal, step, busy: !signal && !!input.busy?.has(desk.id), skipped: at !== undefined && !(signal && signal.at > at) }]
  })
  const rank = (r: QueueRow) => (r.busy ? 2 : r.skipped ? 1 : 0)
  return rows
    .map((r, i) => ({ r, i }))
    .sort((a, b) => rank(a.r) - rank(b.r) || (rank(a.r) === 1 ? input.skippedAt![a.r.desk.id] - input.skippedAt![b.r.desk.id] : 0) || a.i - b.i)
    .map(({ r }) => r)
}

/** The row to go to after the one of `deskId`: the next one round the Queue that is neither put back nor busy, else just the next one. */
export function nextRow(rows: readonly QueueRow[], deskId: string): QueueRow | undefined {
  const i = rows.findIndex((r) => r.desk.id === deskId)
  const others = i < 0 ? [...rows] : [...rows.slice(i + 1), ...rows.slice(0, i)]
  return others.find((r) => !r.busy && !r.skipped) ?? others[0]
}
