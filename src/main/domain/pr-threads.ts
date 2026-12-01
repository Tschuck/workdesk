/**
 * The review threads of a branch's pull request on GitHub, and how they belong to the local review comments
 * (`.review/comments.json`): a comment sent from WorkDesk is linked to its thread; one of yours on the same path and line counts as the same.
 */
import type { ReviewComment } from './local-review'

export interface PrThreadComment {
  /** GraphQL node id */
  id: string
  author: string
  body: string
  createdAt: string
  /** you may change it (your own) */
  editable: boolean
  /** in your pending review: only you see it until you submit the review on GitHub */
  pending: boolean
}

export interface PrThread {
  id: string
  path: string
  /** the line in the pull request's head; none when the code it was on is gone */
  line?: number
  resolved: boolean
  outdated: boolean
  comments: PrThreadComment[]
}

export interface PrThreads {
  owner: string
  repo: string
  number: number
  url: string
  /** node id of the pull request */
  id: string
  /** your pending review, where new comments and replies go */
  pendingReviewId?: string
  threads: PrThread[]
}

/** What WorkDesk keeps per Branch folder next to the shared comments file: the GitHub thread and the Claude session of a comment. */
export interface ReviewLinks {
  github: Record<string, string>
  sessions: Record<string, { tabId: string; paneId: string }>
}

export const LINKS_FILE = 'workdesk.json'

export function parseLinks(raw: string): ReviewLinks {
  try {
    const data = JSON.parse(raw) as Partial<ReviewLinks>
    const obj = (x: unknown) => (x && typeof x === 'object' && !Array.isArray(x) ? x : {})
    return { github: obj(data.github) as ReviewLinks['github'], sessions: obj(data.sessions) as ReviewLinks['sessions'] }
  } catch {
    return { github: {}, sessions: {} }
  }
}

export const serializeLinks = (links: ReviewLinks): string => JSON.stringify(links, null, 2) + '\n'

export const THREADS_QUERY = `query($owner: String!, $repo: String!, $number: Int!) {
  repository(owner: $owner, name: $repo) {
    pullRequest(number: $number) {
      id url
      reviews(states: PENDING, first: 1) { nodes { id } }
      reviewThreads(first: 100) {
        nodes {
          id isResolved isOutdated path line originalLine
          comments(first: 50) { nodes { id body createdAt state viewerCanUpdate author { login } } }
        }
      }
    }
  }
}`

/** a new pending review of yours (no event: it stays a draft) */
export const START_REVIEW = `mutation($pr: ID!) { addPullRequestReview(input: { pullRequestId: $pr }) { pullRequestReview { id } } }`
export const ADD_THREAD = `mutation($review: ID!, $path: String!, $line: Int!, $body: String!) {
  addPullRequestReviewThread(input: { pullRequestReviewId: $review, path: $path, line: $line, side: RIGHT, body: $body }) { thread { id } }
}`
export const REPLY = `mutation($review: ID!, $thread: ID!, $body: String!) {
  addPullRequestReviewThreadReply(input: { pullRequestReviewId: $review, pullRequestReviewThreadId: $thread, body: $body }) { comment { id } }
}`
export const EDIT = `mutation($id: ID!, $body: String!) { updatePullRequestReviewComment(input: { pullRequestReviewCommentId: $id, body: $body }) { pullRequestReviewComment { id } } }`

interface Obj { [k: string]: any }

export function parseThreads(data: unknown, owner: string, repo: string, number: number): PrThreads {
  const pr = (data as Obj)?.repository?.pullRequest as Obj | undefined
  if (!pr) throw new Error(`Pull request ${owner}/${repo}#${number} not found`)
  return {
    owner,
    repo,
    number,
    url: String(pr.url),
    id: String(pr.id),
    pendingReviewId: pr.reviews?.nodes?.[0]?.id,
    threads: ((pr.reviewThreads?.nodes ?? []) as Obj[]).map((t) => ({
      id: String(t.id),
      path: String(t.path),
      line: t.line ?? t.originalLine ?? undefined,
      resolved: !!t.isResolved,
      outdated: !!t.isOutdated,
      comments: ((t.comments?.nodes ?? []) as Obj[]).map((c) => ({
        id: String(c.id),
        author: String(c.author?.login ?? 'ghost'),
        body: String(c.body ?? ''),
        createdAt: String(c.createdAt ?? ''),
        editable: !!c.viewerCanUpdate,
        pending: c.state === 'PENDING'
      }))
    }))
  }
}

/**
 * Which thread belongs to which local comment: the linked one, else a thread you started on the same path and line.
 * The threads of no comment are listed on their own (answers and comments of others).
 */
export function coupleThreads(comments: readonly ReviewComment[], threads: readonly PrThread[], links: ReviewLinks['github'], me: string): { byComment: Record<string, PrThread>; alone: PrThread[] } {
  const byComment: Record<string, PrThread> = {}
  const taken = new Set<string>()
  for (const c of comments) {
    const t = threads.find((x) => x.id === links[c.id])
    if (t) (byComment[c.id] = t), taken.add(t.id)
  }
  for (const c of comments) {
    if (byComment[c.id]) continue
    const t = threads.find((x) => !taken.has(x.id) && x.path === c.path && x.line === c.line && x.comments[0]?.author === me)
    if (t) (byComment[c.id] = t), taken.add(t.id)
  }
  return { byComment, alone: threads.filter((t) => !taken.has(t.id)) }
}

/** What the Claude of one comment is told: that comment only, no commit, and to tick it off when done. */
export function commentPrompt(c: Pick<ReviewComment, 'id' | 'path' | 'line' | 'text'>, thread?: PrThread): string {
  const talk = thread && thread.comments.length > 1 ? `\n\nThe conversation on the pull request:\n${thread.comments.map((x) => `${x.author}: ${x.body}`).join('\n')}` : ''
  return `Address this one review comment, nothing else:

${c.path}:${c.line}
${c.text}${talk}

Change only what it asks for. Do not commit. When you are done, run \`workdesk review resolve ${c.id}\` and tell me in two lines what you changed.`
}
