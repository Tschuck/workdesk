import { describe, expect, it } from 'vitest'
import { dayReport } from './day'
import type { DeskEvent } from './events'
import type { Todo } from './types'

const at = (day: string, h: number) => new Date(`${day}T${String(h).padStart(2, '0')}:00:00`).getTime()
const todo = (id: string, deskId: string | undefined, resolvedAt?: number, over: Partial<Todo> = {}): Todo => ({ id, title: id, topics: [], list: 'today', deskId, resolved: resolvedAt !== undefined, resolvedAt, createdAt: 0, ...over })
const ev = (type: DeskEvent['type'], text: string, ms: number): DeskEvent => ({ type, text, at: ms })

describe('the Day page', () => {
  const day = '2026-11-26'
  const desks = [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }, { id: 'c', name: 'C' }, { id: 'd', name: 'D' }]
  const todos = [todo('a2', 'a', at(day, 15)), todo('a1', 'a', at(day, 9)), todo('old', 'a', at('2026-11-25', 9)), todo('open', 'a'), todo('loose', undefined, at(day, 10)), todo('ok', 'c', at(day, 11), { step: 'approve' })]
  const events = {
    a: [ev('todo', 'Todo resolved: a1', at(day, 9)), ev('signal', 'Claude finished: done', at(day, 12)), ev('stage', 'Stage: x → y', at('2026-11-25', 8))],
    b: [ev('signal', 'CI finished', at(day, 10))],
    d: [ev('branch', 'Branch added: p · x', at(day, 8))]
  }
  const r = dayReport(day, desks, todos, events, { [day]: { a: 600, b: 1200, gone: 300 } })

  it('lists the WorkDesks with time, a ticked Todo or a change of yours, the most time first; news from outside alone does not count', () => {
    expect(r.desks.map((d) => d.deskId)).toEqual(['b', 'a', 'c', 'd'])
    expect(r.desks.find((d) => d.deskId === 'b')).toBeDefined()
  })

  it('has the Todos ticked that day in order, the Claude Signals counted, and the other events of the day', () => {
    expect(r.done.map((t) => t.id)).toEqual(['a1', 'loose', 'ok', 'a2'])
    const a = r.desks.find((d) => d.deskId === 'a')!
    expect(a.done.map((t) => t.id)).toEqual(['a1', 'a2'])
    expect([a.events, a.finished, a.asked]).toEqual([[], 1, 0])
  })

  it('counts the time of the day (also of cleared WorkDesks), finished Claude sessions and approvals', () => {
    expect([r.seconds, r.finished, r.reviewed]).toEqual([2100, 1, 1])
  })
})
