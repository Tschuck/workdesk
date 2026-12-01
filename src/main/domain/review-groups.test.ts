import { describe, expect, it } from 'vitest'
import { reviewGroupOf } from './review'
import type { ReviewInfo, Stage } from './types'

const pr = (state: 'open' | 'merged', verdict?: string): ReviewInfo => ({ owner: 'o', repo: 'r', number: 1, url: '', snapshot: { state, headSha: '', reviewRequested: false, commentCount: 0, ci: 'success', myReview: verdict ? { state: verdict, commitId: '' } : undefined } })
const group = (stage: Stage, ...reviews: ReviewInfo[]) => reviewGroupOf({ stage, reviews })

describe('the groups of the Pull requests section', () => {
  it('follows the review Stage, and a Stage set by hand outside them is Other', () => {
    expect([group('re-review'), group('to-review'), group('done'), group('implement')]).toEqual(['re-review', 'to-review', 'done', 'other'])
  })

  it('splits the waiting ones by your verdict on the open pull requests: changes on any, approved on all, else commented', () => {
    expect(group('reviewed-waiting', pr('open', 'APPROVED'), pr('open', 'CHANGES_REQUESTED'))).toBe('changes')
    expect(group('reviewed-waiting', pr('open', 'APPROVED'), pr('merged', 'COMMENTED'))).toBe('approved')
    expect(group('reviewed-waiting', pr('open', 'APPROVED'), pr('open', 'COMMENTED'))).toBe('commented')
    expect(group('reviewed-waiting')).toBe('commented')
  })
})
