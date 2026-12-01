import { describe, expect, it } from 'vitest'
import { currentEntry, nextEntry, queue, type QueueSession } from './queue'
import type { Signal, Todo, WorkDesk } from './types'

const desk = (id: string, priority: number, over: Partial<WorkDesk> = {}): WorkDesk => ({ id, name: id, stage: 'implement', stageOverridden: false, priority, presence: 'inactive', todoIds: [], branches: [], signals: [], createdAt: 0, ...over })
const todo = (id: string, deskId: string, resolved = false): Todo => ({ id, title: id, topics: [], list: 'today', deskId, resolved, createdAt: 0 })
const signal = (id: string, at: number, paneId?: string): Signal => ({ id, type: 'claude-needs-input', at, read: false, ...(paneId ? { paneId } : {}) })
const session = (deskId: string, paneId: string, state: QueueSession['state']): QueueSession => ({ deskId, paneId, tabId: `tab-${paneId}`, tabName: paneId, state })
const ids = (groups: ReturnType<typeof queue>) => groups.map((g) => g.desk.id)
const keys = (groups: ReturnType<typeof queue>) => groups.map((g) => g.entries.map((e) => e.key))

describe('the Queue', () => {
  it('has the first open step of each WorkDesk, in the order of the left panel, and leaves out ones with nothing to do', () => {
    const desks = [desk('b', 1, { todoIds: ['b1', 'b2'] }), desk('a', 0, { todoIds: ['a1'] }), desk('empty', 2), desk('done', 3, { todoIds: ['d1'] })]
    const todos = [todo('b1', 'b', true), todo('b2', 'b'), todo('a1', 'a'), todo('d1', 'done', true)]
    expect(keys(queue(desks, todos, 0))).toEqual([['t:a1'], ['t:b2']])
  })

  it('shows the Todos ticked today (not older ones) and keeps a WorkDesk with nothing left but those, at the end', () => {
    const now = new Date('2026-11-26T15:00:00').getTime()
    const desks = [desk('done', 0, { todoIds: ['d1', 'd0'] }), desk('b', 1, { todoIds: ['b0', 'b1', 'b2'] }), desk('old', 2, { todoIds: ['o1'] })]
    const todos = [{ ...todo('d1', 'done', true), resolvedAt: now - 3600_000 }, { ...todo('d0', 'done', true), resolvedAt: now - 2 * 86_400_000 }, { ...todo('b0', 'b', true), resolvedAt: now - 86_400_000 }, { ...todo('b1', 'b', true), resolvedAt: now - 60_000 }, todo('b2', 'b'), { ...todo('o1', 'old', true), resolvedAt: now - 86_400_000 }]
    const groups = queue(desks, todos, now)
    expect(groups.map((g) => [g.desk.id, g.checklist.map((t) => t.id), g.doneToday, g.done])).toEqual([['b', ['b1', 'b2'], 1, false], ['done', ['d1'], 1, true]])
    expect(nextEntry(groups, 'b', 't:b2')).toBeUndefined()
  })

  it('has one entry per Claude session, with its Signal, before the other Signals and the next step; working ones last', () => {
    const d = desk('a', 0, { todoIds: ['a1'], signals: [signal('ask', 5, 'p2'), signal('news', 6)] })
    const sessions = [session('a', 'p1', 'working'), session('a', 'p2', 'waiting'), session('a', 'p3', 'idle'), session('b', 'p9', 'waiting')]
    const [g] = queue([d], [todo('a1', 'a')], 0, { sessions })
    expect(g.entries.map((e) => [e.key, e.needsYou])).toEqual([['s:a:p2', true], ['g:news', true], ['t:a1', true], ['s:a:p1', false]])
    expect(g.entries[0]).toMatchObject({ kind: 'session', signal: { id: 'ask' }, session: { tabId: 'tab-p2' } })
  })

  it('leaves out a finished Claude whose Signal was read', () => {
    const d = desk('a', 0, { signals: [signal('done', 1, 'p1')] })
    expect(keys(queue([d], [], 0, { sessions: [session('a', 'p1', 'finished')] }))).toEqual([['s:a:p1']])
    expect(queue([{ ...d, signals: [] }], [], 0, { sessions: [session('a', 'p1', 'finished')] })).toEqual([])
  })

  it('puts a WorkDesk where only a Claude works at the end, and brings it up when it asks', () => {
    const desks = [desk('a', 0), desk('b', 1, { todoIds: ['b1'] })]
    const groups = queue(desks, [todo('b1', 'b')], 0, { sessions: [session('a', 'p1', 'working')] })
    expect(groups.map((g) => [g.desk.id, g.busy])).toEqual([['b', false], ['a', true]])
    expect(ids(queue(desks, [todo('b1', 'b')], 0, { sessions: [session('a', 'p1', 'waiting')] }))).toEqual(['a', 'b'])
  })

  it('leaves out archived, postponed and clearable WorkDesks', () => {
    const desks = [desk('x', 0, { todoIds: ['x1'], archived: true, signals: [signal('s', 1)] }), desk('p', 1, { todoIds: ['p1'], postponedUntil: 100 }), desk('c', 2, { todoIds: ['c1'] }), desk('a', 3, { todoIds: ['a1'] })]
    const todos = ['x', 'p', 'c', 'a'].map((id) => todo(id + '1', id))
    expect(ids(queue(desks, todos, 50, { closable: new Set(['c']) }))).toEqual(['a'])
    expect(ids(queue(desks, todos, 150, { closable: new Set(['c']) }))).toEqual(['p', 'a'])
  })

  it('puts the ones put back with Later at the end, first put back first, until a new Signal comes', () => {
    const desks = ['a', 'b', 'c'].map((id, i) => desk(id, i, { todoIds: [id + '1'] }))
    const todos = desks.map((d) => todo(d.id + '1', d.id))
    expect(ids(queue(desks, todos, 0, { skippedAt: { a: 20, b: 10 } }))).toEqual(['c', 'b', 'a'])
    const asked = desks.map((d) => (d.id === 'a' ? { ...d, signals: [signal('s', 30)] } : d))
    expect(ids(queue(asked, todos, 0, { skippedAt: { a: 20, b: 10 } }))).toEqual(['a', 'c', 'b'])
  })
})

describe('going round the Queue', () => {
  const desks = [desk('a', 0, { todoIds: ['a1'], signals: [signal('ask', 1, 'p1')] }), desk('b', 1, { todoIds: ['b1'] }), desk('c', 2, { todoIds: ['c1'] })]
  const todos = desks.map((d) => todo(d.id + '1', d.id))
  const sessions = [session('a', 'p1', 'waiting'), session('a', 'p2', 'working')]

  it('acts on the entry the Queue opened while it is there, else on the first that needs you', () => {
    const groups = queue(desks, todos, 0, { sessions })
    expect(currentEntry(groups, 'a', 't:a1')?.entry.key).toBe('t:a1')
    expect(currentEntry(groups, 'a', 'gone')?.entry.key).toBe('s:a:p1')
    // a working Claude is not one to act on
    expect(currentEntry(groups, 'a', 's:a:p2')?.entry.key).toBe('s:a:p1')
    expect(currentEntry(groups, 'nope')).toBeUndefined()
  })

  it('goes to the next entry that needs you, also in the same WorkDesk, round to the start, skipping WorkDesks put back', () => {
    const groups = queue(desks, todos, 0, { sessions, skippedAt: { b: 1 } })
    expect(ids(groups)).toEqual(['a', 'c', 'b'])
    expect(nextEntry(groups, 'a', 's:a:p1')?.entry.key).toBe('t:a1')
    expect(nextEntry(groups, 'a', 't:a1')?.entry.key).toBe('t:c1')
    expect(nextEntry(groups, 'c', 't:c1')?.entry.key).toBe('s:a:p1')
    // Later: one of another WorkDesk
    expect(nextEntry(groups, 'a', 's:a:p1', true)?.entry.key).toBe('t:c1')
    // an entry that is gone counts from its WorkDesk
    expect(nextEntry(groups, 'c', 'gone')?.entry.key).toBe('t:c1')
    // the only entry: nowhere to go
    expect(nextEntry(queue([desks[1]], todos, 0), 'b', 't:b1')).toBeUndefined()
  })
})
