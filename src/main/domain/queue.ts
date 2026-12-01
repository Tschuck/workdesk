import type { ClaudeRow } from './claude-overview'
import { deskChecklist } from './desk-todos'
import { sidebarOrder } from './order'
import { isPostponed } from './postpone'
import { openSignals } from './signal'
import { dayKey } from './time-tracking'
import type { Signal, Todo, WorkDesk } from './types'

/** What the Queue knows of a Claude session: from the Claude overview (the hooks). */
export type QueueSession = Pick<ClaudeRow, 'deskId' | 'paneId' | 'tabId' | 'tabName' | 'state' | 'since' | 'message'>

/** One line of the Queue. `needsYou`: Done and Later go through it; a Claude that is working is only shown. */
export type QueueEntry = { key: string; needsYou: boolean } & (
  | { kind: 'session'; session: QueueSession; signal?: Signal }
  | { kind: 'signal'; signal: Signal }
  | { kind: 'step'; step: Todo }
)

/** A WorkDesk in the Queue with its entries. */
export interface QueueGroup {
  desk: WorkDesk
  entries: QueueEntry[]
  /** the desk checklist: the open Todos and those ticked today (the next open one is the step entry) */
  checklist: Todo[]
  /** Todos of it ticked today */
  doneToday: number
  /** put back with Later */
  skipped: boolean
  /** nothing needs you, a Claude works in it: it waits at the end */
  busy: boolean
  /** nothing left in it, but Todos ticked today: shown at the very end, for the progress */
  done: boolean
}

export interface QueueInput {
  /** the WorkDesks that can be cleared: nothing is left to do there but clearing */
  closable?: ReadonlySet<string>
  /** the Claude sessions of the WorkDesks */
  sessions?: readonly QueueSession[]
  /** when each WorkDesk was put back with Later (ms since the epoch); a Signal after that brings it up again */
  skippedAt?: Readonly<Record<string, number>>
}

// a Claude that asks first, one that finished next (with the other Signals), then the next Todo, the working ones last
const rankOf = (e: QueueEntry): number => (e.kind === 'session' ? { waiting: 0, finished: 1, working: 3, idle: 3 }[e.session.state] : e.kind === 'signal' ? 1 : 2)

/** The entries of a WorkDesk: its Claude sessions that ask, finished or work, its other open Signals and its next open Todo. */
function entriesOf(desk: WorkDesk, todos: readonly Todo[], sessions: readonly QueueSession[]): QueueEntry[] {
  const signals = openSignals(desk)
  const sessionEntries = sessions
    .filter((s) => s.deskId === desk.id)
    .flatMap((session): QueueEntry[] => {
      const signal = signals.find((g) => g.paneId === session.paneId)
      // a finished one whose Signal was read (you looked) is done with, like an idle one
      if (session.state === 'idle' || (session.state === 'finished' && !signal)) return []
      return [{ key: `s:${desk.id}:${session.paneId}`, kind: 'session', session, signal, needsYou: session.state !== 'working' }]
    })
  const taken = new Set(sessionEntries.flatMap((e) => (e.kind === 'session' && e.signal ? [e.signal.id] : [])))
  const signalEntries = signals.filter((g) => !taken.has(g.id)).map((signal): QueueEntry => ({ key: `g:${signal.id}`, kind: 'signal', signal, needsYou: true }))
  const step = deskChecklist(desk, todos).find((t) => !t.resolved)
  const stepEntries: QueueEntry[] = step ? [{ key: `t:${step.id}`, kind: 'step', step, needsYou: true }] : []
  return [...sessionEntries, ...signalEntries, ...stepEntries]
    .map((e, i) => ({ e, i }))
    .sort((a, b) => rankOf(a.e) - rankOf(b.e) || a.i - b.i)
    .map(({ e }) => e)
}

/**
 * The Queue: per WorkDesk what is there for you (Claude sessions, Signals, the next Todo), in the order of the left panel, then the
 * WorkDesks put back with Later (the first put back first), then the ones where only a Claude works. Archived, postponed and clearable
 * WorkDesks are left out, and those with nothing in them; one with nothing left but Todos ticked today comes last, for the progress.
 */
export function queue(desks: readonly WorkDesk[], todos: readonly Todo[], now: number, input: QueueInput = {}): QueueGroup[] {
  const groups = sidebarOrder(desks, input.closable).flatMap(({ desk }): QueueGroup[] => {
    if (desk.archived || input.closable?.has(desk.id) || isPostponed(desk, now)) return []
    const entries = entriesOf(desk, todos, input.sessions ?? [])
    const today = dayKey(now)
    // older ticked ones are left out: a WorkDesk goes on over days, the list shows what today brought
    const checklist = deskChecklist(desk, todos).filter((t) => !t.resolved || (t.resolvedAt !== undefined && dayKey(t.resolvedAt) === today))
    const doneToday = checklist.filter((t) => t.resolved).length
    if (entries.length === 0 && doneToday === 0) return []
    const at = input.skippedAt?.[desk.id]
    const newest = Math.max(0, ...openSignals(desk).map((s) => s.at))
    const done = entries.length === 0
    return [{ desk, entries, checklist, doneToday, skipped: !done && at !== undefined && !(newest > at), busy: !done && !entries.some((e) => e.needsYou), done }]
  })
  const rank = (g: QueueGroup) => (g.done ? 3 : g.busy ? 2 : g.skipped ? 1 : 0)
  return groups
    .map((g, i) => ({ g, i }))
    .sort((a, b) => rank(a.g) - rank(b.g) || (rank(a.g) === 1 ? input.skippedAt![a.g.desk.id] - input.skippedAt![b.g.desk.id] : 0) || a.i - b.i)
    .map(({ g }) => g)
}

export interface QueueStop {
  group: QueueGroup
  entry: QueueEntry
}

/** The entry the keys act on in a WorkDesk: the one the Queue opened while it is still there, else the first that needs you. */
export function currentEntry(groups: readonly QueueGroup[], deskId: string | undefined, key?: string): QueueStop | undefined {
  const group = groups.find((g) => g.desk.id === deskId)
  const entry = group && (group.entries.find((e) => e.key === key && e.needsYou) ?? group.entries.find((e) => e.needsYou))
  return group && entry ? { group, entry } : undefined
}

/**
 * The entry to go to after `key` (of WorkDesk `deskId`): the next one round the Queue that needs you and is not of a WorkDesk put back,
 * else just the next one that needs you. When `key` is gone, it counts from where its WorkDesk is. `leave`: one of another WorkDesk (Later).
 */
export function nextEntry(groups: readonly QueueGroup[], deskId: string, key?: string, leave = false): QueueStop | undefined {
  const all = groups.flatMap((group) => group.entries.filter((e) => e.needsYou).map((entry) => ({ group, entry })))
  let at = all.findIndex((s) => s.entry.key === key)
  if (at < 0) at = all.findIndex((s) => s.group.desk.id === deskId) - 1
  if (at < -1) at = all.length - 1
  const others = [...all.slice(at + 1), ...all.slice(0, Math.max(at + 1, 0))].filter((s) => s.entry.key !== key && !(leave && s.group.desk.id === deskId))
  return others.find((s) => !s.group.skipped) ?? others[0]
}
