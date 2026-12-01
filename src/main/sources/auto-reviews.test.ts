import { describe, expect, it } from 'vitest'
import type { WorkDesk } from '../domain/types'
import { autoReviewPicks } from './auto-reviews'
import type { Candidate } from './source'

const asked = (id: string, over: Partial<Candidate> = {}): Candidate => ({ id, title: id, url: '', ...over })
const desk = (over: Partial<WorkDesk>): WorkDesk => ({ id: 'd', name: 'd', stage: 'to-review', stageOverridden: false, priority: 0, presence: 'inactive', todoIds: [], branches: [], signals: [], createdAt: 0, ...over })

describe('review WorkDesks started by themselves', () => {
  const projects = [{ url: 'git@github.com:o/on.git', autoReviewDesks: true }, { url: 'https://github.com/o/off', autoReviewDesks: false }]

  it('picks the review requests of Projects that have it on, not drafts or dependency updates', () => {
    const picks = autoReviewPicks([asked('o/on#1'), asked('o/off#2'), asked('o/other#3'), asked('o/on#4', { draft: true }), asked('o/on#5', { dependencyUpdate: true })], projects, [], [])
    expect(picks.map((c) => c.id)).toEqual(['o/on#1'])
  })

  it('leaves out one a WorkDesk has (as a work item or a review) and one it started before', () => {
    const desks = [desk({ items: [{ kind: 'pr', id: 'o/on#1', title: '' }] }), desk({ reviews: [{ owner: 'o', repo: 'on', number: 2, url: '' }] })]
    expect(autoReviewPicks([asked('o/on#1'), asked('o/on#2'), asked('o/on#3'), asked('o/on#4')], projects, desks, ['o/on#3']).map((c) => c.id)).toEqual(['o/on#4'])
  })
})
