import type { DeskEvent } from './events'
import { dayKey, type TimeLog } from './time-tracking'
import type { Todo } from './types'

/** A WorkDesk on the Day page: the time in it, the Todos ticked off and what else happened there that day. */
export interface DayDesk {
  deskId: string
  name: string
  seconds: number
  done: Todo[]
  /** times a Claude finished, and asked you */
  finished: number
  asked: number
  /** oldest first; Todo lines (they are `done`) and Signals (counted) are left out */
  events: DeskEvent[]
}

export interface DayReport {
  day: string
  seconds: number
  /** all Todos ticked off that day, also those of no WorkDesk */
  done: Todo[]
  /** Claude sessions that finished */
  finished: number
  /** pull requests approved (their Approve step ticked) */
  reviewed: number
  /** the most time first */
  desks: DayDesk[]
}

// you did these in the WorkDesk; Signals and pull request news come from outside and alone do not make it a WorkDesk you worked in
const YOURS = new Set<DeskEvent['type']>(['started', 'name', 'stage', 'presence', 'branch', 'todo'])

/** What was done on a day (`YYYY-MM-DD`): the WorkDesks with time, a ticked Todo or a change of yours in them. */
export function dayReport(day: string, desks: readonly { id: string; name: string }[], todos: readonly Todo[], events: Readonly<Record<string, readonly DeskEvent[]>>, log: TimeLog): DayReport {
  const done = todos.filter((t) => t.resolved && t.resolvedAt !== undefined && dayKey(t.resolvedAt) === day).sort((a, b) => a.resolvedAt! - b.resolvedAt!)
  const of = (id: string) => (events[id] ?? []).filter((e) => dayKey(e.at) === day).sort((a, b) => a.at - b.at)
  const rows = desks
    .map((d): DayDesk & { yours: boolean } => {
      const all = of(d.id)
      const count = (prefix: string) => all.filter((e) => e.type === 'signal' && e.text.startsWith(prefix)).length
      return {
        deskId: d.id,
        name: d.name,
        seconds: log[day]?.[d.id] ?? 0,
        done: done.filter((t) => t.deskId === d.id),
        finished: count('Claude finished'),
        asked: count('Claude needs input'),
        events: all.filter((e) => e.type !== 'todo' && e.type !== 'signal'),
        yours: all.some((e) => YOURS.has(e.type))
      }
    })
    .filter((d) => d.seconds > 0 || d.done.length > 0 || d.yours)
    .sort((a, b) => b.seconds - a.seconds || b.done.length - a.done.length)
    .map(({ yours: _, ...d }) => d)
  return {
    day,
    seconds: Object.values(log[day] ?? {}).reduce((a, b) => a + b, 0),
    done,
    finished: rows.reduce((a, d) => a + d.finished, 0),
    reviewed: done.filter((t) => t.step === 'approve').length,
    desks: rows
  }
}
