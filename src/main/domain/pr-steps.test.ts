import { describe, expect, it } from 'vitest'
import { followPr, missingPrSteps } from './pr-steps'
import type { DeskItem, Todo, WorkDesk } from './types'

const desk = (items: DeskItem[], reviews: WorkDesk['reviews'] = []): WorkDesk => ({ id: 'd', name: 'd', stage: 'implement', stageOverridden: false, priority: 0, presence: 'inactive', todoIds: [], items, reviews, branches: [], signals: [], createdAt: 0 })
const pr = (id: string, role?: DeskItem['role']): DeskItem => ({ kind: 'pr', id, title: id, ...(role ? { role } : {}) })
let n = 0
const newId = () => `t${n++}`

describe('PR steps', () => {
  it('adds the checklist of a pull request you review, ending with Approve', () => {
    const made = missingPrSteps(desk([pr('o/r#12', 'review')]), [], newId, 0)
    expect(made.map((t) => t.title)).toEqual(['Run the Claude review #12', "Go through Claude's comments #12", 'Self review #12', 'Approve #12'])
    expect(made.every((t) => t.deskId === 'd' && t.pr === 'o/r#12' && !t.resolved)).toBe(true)
    expect(made.map((t) => t.step)).toEqual([undefined, undefined, undefined, 'approve'])
  })

  it('uses the steps set in the settings, and always ends with the step followed on GitHub', () => {
    expect(missingPrSteps(desk([pr('o/r#5', 'mine')]), [], newId, 0, ['Ask Claude']).map((t) => t.title)).toEqual(['Ask Claude #5', 'Ready for review #5'])
    expect(missingPrSteps(desk([pr('o/r#6', 'review')]), [], newId, 0, []).map((t) => t.title)).toEqual(['Approve #6'])
  })

  it('ends your own with Ready for review, and takes one without a role as yours unless the WorkDesk reviews it', () => {
    expect(missingPrSteps(desk([pr('o/r#1', 'mine')]), [], newId, 0).at(-1)?.step).toBe('ready')
    expect(missingPrSteps(desk([pr('o/r#2')]), [], newId, 0).at(-1)?.step).toBe('ready')
    expect(missingPrSteps(desk([pr('o/r#3')], [{ owner: 'o', repo: 'r', number: 3, url: '' }]), [], newId, 0).at(-1)?.step).toBe('approve')
  })

  it('never adds the steps of a pull request twice', () => {
    const d = desk([pr('o/r#1', 'mine'), pr('o/r#2', 'mine')])
    const first = missingPrSteps(d, [], newId, 0)
    const some: Todo[] = first.filter((t) => t.pr === 'o/r#1').slice(0, 1)
    expect(missingPrSteps(d, first, newId, 0)).toEqual([])
    expect(missingPrSteps(d, some, newId, 0).every((t) => t.pr === 'o/r#2')).toBe(true)
  })
})

describe('PR steps following GitHub', () => {
  const steps = (role: 'review' | 'mine') => missingPrSteps(desk([pr('o/r#9', role)]), [], newId, 0)
  const open = { state: 'open' as const, draft: false, again: false }
  const openSteps = (todos: readonly Todo[]) => todos.filter((t) => !t.resolved).map((t) => t.title)

  it('resolves every step once the pull request is merged or closed', () => {
    const { todos, added } = followPr(steps('mine'), 'd', 'o/r#9', { ...open, state: 'merged' }, 5, newId)
    expect(openSteps(todos)).toEqual([])
    expect(todos.every((t) => t.resolvedAt === 5)).toBe(true)
    expect(added).toEqual([])
  })

  it('resolves Approve once you approved, unless you are asked again', () => {
    const before = steps('review')
    expect(openSteps(followPr(before, 'd', 'o/r#9', { ...open, myReview: 'APPROVED' }, 1, newId).todos)).toEqual(['Run the Claude review #9', "Go through Claude's comments #9", 'Self review #9'])
    expect(followPr(before, 'd', 'o/r#9', { ...open, myReview: 'APPROVED', again: true }, 1, newId).todos).toBe(before)
  })

  it('resolves Ready for review when the pull request leaves draft, not when it never was one', () => {
    const before = steps('mine')
    expect(openSteps(followPr(before, 'd', 'o/r#9', { ...open, wasDraft: true }, 1, newId).todos)).not.toContain('Ready for review #9')
    expect(followPr(before, 'd', 'o/r#9', open, 1, newId).todos).toBe(before)
    expect(followPr(before, 'd', 'o/r#9', { ...open, wasDraft: true, draft: true }, 1, newId).todos).toBe(before)
  })

  it('adds Review again and Approve when you are asked again after every step was done', () => {
    const done = steps('review').map((t) => ({ ...t, resolved: true }))
    const { todos, added } = followPr(done, 'd', 'o/r#9', { ...open, myReview: 'APPROVED', again: true }, 1, newId)
    expect(added.map((t) => [t.title, t.step])).toEqual([['Review again #9', undefined], ['Approve #9', 'approve']])
    expect(openSteps(todos)).toEqual(['Review again #9', 'Approve #9'])
    // not while a step is open, not for your own, not for a pull request without steps
    expect(followPr(todos, 'd', 'o/r#9', { ...open, again: true }, 2, newId).added).toEqual([])
    expect(followPr(steps('mine').map((t) => ({ ...t, resolved: true })), 'd', 'o/r#9', { ...open, again: true }, 1, newId).added).toEqual([])
    expect(followPr([], 'd', 'o/r#9', { ...open, again: true }, 1, newId)).toEqual({ todos: [], added: [] })
  })
})
