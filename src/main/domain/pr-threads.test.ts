import { describe, expect, it } from 'vitest'
import { commentPrompt, coupleThreads, parseLinks, parseThreads, type PrThread } from './pr-threads'

const thread = (id: string, path: string, line: number | undefined, author: string, more: string[] = []): PrThread => ({
  id,
  path,
  line,
  resolved: false,
  outdated: false,
  comments: [author, ...more].map((a, i) => ({ id: `${id}-${i}`, author: a, body: `${a} says`, createdAt: '', editable: a === 'me', pending: false }))
})

describe('pull request threads', () => {
  it('reads the threads, the pending review and an outdated line', () => {
    const data = {
      repository: {
        pullRequest: {
          id: 'PR1',
          url: 'https://github.com/o/r/pull/3',
          reviews: { nodes: [{ id: 'REV' }] },
          reviewThreads: { nodes: [{ id: 'T1', isResolved: true, isOutdated: true, path: 'a.ts', line: null, originalLine: 7, comments: { nodes: [{ id: 'C1', body: 'x', createdAt: 'now', state: 'PENDING', viewerCanUpdate: true, author: { login: 'me' } }] } }] }
        }
      }
    }
    const p = parseThreads(data, 'o', 'r', 3)
    expect(p.pendingReviewId).toBe('REV')
    expect(p.threads[0]).toMatchObject({ id: 'T1', line: 7, resolved: true, outdated: true })
    expect(p.threads[0].comments[0]).toMatchObject({ author: 'me', editable: true, pending: true })
    expect(() => parseThreads({ repository: {} }, 'o', 'r', 3)).toThrow('not found')
  })

  it('couples a linked thread, else one you started on the same line; the rest is on its own', () => {
    const comments = [
      { id: 'a', path: 'x.ts', line: 1, text: '' },
      { id: 'b', path: 'x.ts', line: 5, text: '' },
      { id: 'c', path: 'y.ts', line: 2, text: '' }
    ]
    const threads = [thread('T1', 'z.ts', 9, 'me'), thread('T2', 'x.ts', 5, 'me'), thread('T3', 'y.ts', 2, 'other')]
    const { byComment, alone } = coupleThreads(comments, threads, { a: 'T1' }, 'me')
    expect(byComment.a.id).toBe('T1')
    expect(byComment.b.id).toBe('T2')
    // someone else's thread on the same line is not yours
    expect(byComment.c).toBeUndefined()
    expect(alone.map((t) => t.id)).toEqual(['T3'])
  })

  it('does not give one thread to two comments', () => {
    const comments = [
      { id: 'a', path: 'x.ts', line: 5, text: '' },
      { id: 'b', path: 'x.ts', line: 5, text: '' }
    ]
    const { byComment } = coupleThreads(comments, [thread('T', 'x.ts', 5, 'me')], {}, 'me')
    expect(Object.keys(byComment)).toEqual(['a'])
  })

  it('reads the links file, and gives empty links for anything else', () => {
    expect(parseLinks('{"github":{"a":"T"}}')).toEqual({ github: { a: 'T' }, sessions: {} })
    expect(parseLinks('nope')).toEqual({ github: {}, sessions: {} })
    expect(parseLinks('[1]')).toEqual({ github: {}, sessions: {} })
  })

  it('tells the Claude of a comment the one comment, its conversation and how to tick it off', () => {
    const p = commentPrompt({ id: 'a', path: 'x.ts', line: 5, text: 'Rename this' }, thread('T', 'x.ts', 5, 'me', ['other']))
    expect(p).toContain('x.ts:5\nRename this')
    expect(p).toContain('other: other says')
    expect(p).toContain('workdesk review resolve a')
    expect(commentPrompt({ id: 'a', path: 'x.ts', line: 5, text: 'Rename' })).not.toContain('conversation')
  })
})
