import { describe, expect, it } from 'vitest'
import { moveTabToDesk, newBrowserPane, newTerminalPane, type DeskLayout } from './layout'

const details = { kind: 'details' as const, id: 'd', name: 'Details' }
const claude = { kind: 'panes' as const, id: 't1', name: 'claude', layout: { type: 'split' as const, direction: 'horizontal' as const, children: [newTerminalPane('p1', '/a/api'), newBrowserPane('p2', 'https://x.dev')] }, pinned: true, group: 'work', branch: '/a/api' }
const shell = { kind: 'panes' as const, id: 't2', name: 'shell', layout: newTerminalPane('p3') }

describe('moving a Tab to another WorkDesk', () => {
  const from: DeskLayout = { tabs: [details, claude, shell], activeTabId: 't1' }
  const to: DeskLayout = { tabs: [{ ...details, id: 'd2' }], activeTabId: 'd2' }

  it('takes it out of one WorkDesk and opens it last in the other, with the terminals to move', () => {
    const r = moveTabToDesk(from, to, 't1')
    expect(r.from.tabs.map((t) => t.id)).toEqual(['d', 't2'])
    expect(r.from.activeTabId).toBe('t2')
    expect(r.to.tabs.map((t) => t.id)).toEqual(['d2', 't1'])
    expect(r.to.activeTabId).toBe('t1')
    expect(r.terminals).toEqual(['p1'])
  })

  it('keeps its pin and group, but not the branch folder of the WorkDesk it left', () => {
    const moved = moveTabToDesk(from, to, 't1').to.tabs[1]
    expect(moved).toMatchObject({ pinned: true, group: 'work' })
    expect(moved).not.toHaveProperty('branch')
  })

  it('moves only Tabs of Panes, never the last one', () => {
    expect(() => moveTabToDesk(from, to, 'd')).toThrow(/belongs to its WorkDesk/)
    expect(() => moveTabToDesk(from, to, 'nope')).toThrow(/Unknown Tab/)
    expect(() => moveTabToDesk({ tabs: [shell], activeTabId: 't2' }, to, 't2')).toThrow(/at least one Tab/)
  })
})
