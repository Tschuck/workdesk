import { describe, expect, it } from 'vitest'
import { nextRow, queue } from './queue'
import type { Signal, Todo, WorkDesk } from './types'

const desk = (id: string, priority: number, over: Partial<WorkDesk> = {}): WorkDesk => ({ id, name: id, stage: 'implement', stageOverridden: false, priority, presence: 'inactive', todoIds: [], branches: [], signals: [], createdAt: 0, ...over })
const todo = (id: string, deskId: string, resolved = false): Todo => ({ id, title: id, topics: [], list: 'today', deskId, resolved, createdAt: 0 })
const signal = (id: string, at: number): Signal => ({ id, type: 'claude-needs-input', at, read: false })
const ids = (rows: ReturnType<typeof queue>) => rows.map((r) => r.desk.id)

describe('the Queue', () => {
  it('has the first open step of each WorkDesk, in the order of the left panel, and leaves out ones with nothing to do', () => {
    const desks = [desk('b', 1, { todoIds: ['b1', 'b2'] }), desk('a', 0, { todoIds: ['a1'] }), desk('empty', 2), desk('done', 3, { todoIds: ['d1'] })]
    const todos = [todo('b1', 'b', true), todo('b2', 'b'), todo('a1', 'a'), todo('d1', 'done', true)]
    const rows = queue(desks, todos, 0)
    expect(rows.map((r) => [r.desk.id, r.step?.id])).toEqual([['a', 'a1'], ['b', 'b2']])
  })

  it('shows an open Signal before the next step, also of a WorkDesk without one', () => {
    const rows = queue([desk('a', 0, { todoIds: ['a1'], signals: [signal('s', 5)] }), desk('q', 1, { signals: [signal('t', 6)] })], [todo('a1', 'a')], 0)
    expect(rows.map((r) => [r.desk.id, r.signal?.id, r.step?.id])).toEqual([['a', 's', 'a1'], ['q', 't', undefined]])
  })

  it('leaves out archived WorkDesks, also with a Signal', () => {
    const desks = [desk('x', 0, { todoIds: ['x1'], archived: true, signals: [signal('s', 1)] }), desk('a', 1, { todoIds: ['a1'] })]
    expect(ids(queue(desks, [todo('x1', 'x'), todo('a1', 'a')], 0))).toEqual(['a'])
  })

  it('leaves out postponed and clearable WorkDesks', () => {
    const desks = [desk('p', 0, { todoIds: ['p1'], postponedUntil: 100 }), desk('c', 1, { todoIds: ['c1'] }), desk('a', 2, { todoIds: ['a1'] })]
    const todos = [todo('p1', 'p'), todo('c1', 'c'), todo('a1', 'a')]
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

  it('puts the ones Claude works in last, unless Claude asks something', () => {
    const desks = ['a', 'b', 'c'].map((id, i) => desk(id, i, { todoIds: [id + '1'] }))
    const todos = desks.map((d) => todo(d.id + '1', d.id))
    const rows = queue(desks, todos, 0, { busy: new Set(['a']), skippedAt: { b: 1 } })
    expect(rows.map((r) => [r.desk.id, r.busy, r.skipped])).toEqual([['c', false, false], ['b', false, true], ['a', true, false]])
    const asking = desks.map((d) => (d.id === 'a' ? { ...d, signals: [signal('s', 2)] } : d))
    expect(ids(queue(asking, todos, 0, { busy: new Set(['a']) }))[0]).toBe('a')
  })

  it('goes round to the next row that is neither put back nor busy, else to the next one', () => {
    const desks = ['a', 'b', 'c', 'd'].map((id, i) => desk(id, i, { todoIds: [id + '1'] }))
    const rows = queue(desks, desks.map((d) => todo(d.id + '1', d.id)), 0, { skippedAt: { c: 1 }, busy: new Set(['d']) })
    expect(ids(rows)).toEqual(['a', 'b', 'c', 'd'])
    expect(nextRow(rows, 'a')?.desk.id).toBe('b')
    expect(nextRow(rows, 'b')?.desk.id).toBe('a')
    expect(nextRow(rows, 'gone')?.desk.id).toBe('a')
    expect(nextRow(rows.slice(2), 'c')?.desk.id).toBe('d')
    expect(nextRow(rows.slice(0, 1), 'a')).toBeUndefined()
  })
})
