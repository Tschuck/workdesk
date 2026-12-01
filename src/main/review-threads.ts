import { ADD_THREAD, commentPrompt, coupleThreads, EDIT, REPLY, START_REVIEW, type PrThread, type PrThreads, type ReviewLinks } from './domain/pr-threads'
import type { WorkDesk } from './domain/types'
import type { ReviewComment } from './domain/local-review'
import type { DeskPrs } from './sources/desk-prs'
import type { GithubApi } from './sources/github/api'
import type { ReviewService } from './review-service'

/** The review comments of a Branch folder with their GitHub threads and Claude sessions. */
export interface CommentThreads {
  me?: string
  pr?: Pick<PrThreads, 'owner' | 'repo' | 'number' | 'url'>
  /** the GitHub thread of a local comment, by its id */
  byComment: Record<string, PrThread>
  /** the threads of no local comment: answers and comments of others */
  alone: PrThread[]
  sessions: ReviewLinks['sessions']
  /** why there are no threads (no pull request, not connected) */
  error?: string
}

interface Deps {
  desk: (id: string) => WorkDesk | undefined
  prsOf: (deskId: string) => Promise<DeskPrs>
  github: (profileId?: string) => Promise<{ api: GithubApi; me: string }>
  reviews: Pick<ReviewService, 'state' | 'links' | 'setLink'>
  /** a new Tab with Claude started in it with the prompt */
  spawn: (deskId: string, cwd: string, name: string, prompt: string) => Promise<{ tabId: string; paneId: string }>
  hasTab: (deskId: string, tabId: string) => Promise<boolean>
}

/**
 * Couples the local review comments to the threads of the branch's pull request. Everything written to GitHub goes into your
 * pending review (made when there is none), so nothing is seen by others until you submit the review on GitHub.
 */
export class ReviewThreadsService {
  constructor(private readonly d: Deps) {}

  /** the open pull request of the Branch folder: the one it is the checkout of, else the open one of its branch */
  private async prOf(deskId: string, rootPath: string): Promise<{ owner: string; repo: string; number: number } | undefined> {
    const b = this.d.desk(deskId)?.branches.find((x) => x.path === rootPath)
    if (!b) return undefined
    const m = b.pr?.match(/^([^/]+)\/([^#]+)#(\d+)$/)
    if (m) return { owner: m[1], repo: m[2], number: Number(m[3]) }
    const bp = (await this.d.prsOf(deskId)).branches.find((x) => x.project === b.project && x.branch === b.branch)
    const open = bp?.prs.find((p) => p.state === 'open')
    const [owner, repo] = bp?.repo?.split('/') ?? []
    return open && owner && repo ? { owner, repo, number: open.number } : undefined
  }

  private async session(deskId: string, rootPath: string) {
    const where = await this.prOf(deskId, rootPath)
    if (!where) throw new Error('This branch has no open pull request')
    const gh = await this.d.github(this.d.desk(deskId)?.profileId)
    return { gh, threads: await gh.api.prThreads(where.owner, where.repo, where.number) }
  }

  async threads(deskId: string, rootPath: string): Promise<CommentThreads> {
    const links = this.d.reviews.links(deskId, rootPath)
    const none = { byComment: {}, alone: [], sessions: links.sessions }
    try {
      if (!(await this.prOf(deskId, rootPath))) return none
      const { gh, threads } = await this.session(deskId, rootPath)
      const { comments } = await this.d.reviews.state(deskId, rootPath)
      return { me: gh.me, pr: { owner: threads.owner, repo: threads.repo, number: threads.number, url: threads.url }, ...coupleThreads(comments, threads.threads, links.github, gh.me), sessions: links.sessions }
    } catch (e) {
      return { ...none, error: e instanceof Error ? e.message : String(e) }
    }
  }

  private async pendingReview(gh: { api: GithubApi }, threads: PrThreads): Promise<string> {
    if (threads.pendingReviewId) return threads.pendingReviewId
    const made = (await gh.api.mutate(START_REVIEW, { pr: threads.id })) as { addPullRequestReview: { pullRequestReview: { id: string } } }
    return made.addPullRequestReview.pullRequestReview.id
  }

  /** a local comment becomes a comment of your pending review on its line, linked to it */
  async send(deskId: string, rootPath: string, commentId: string): Promise<void> {
    const c = (await this.d.reviews.state(deskId, rootPath)).comments.find((x) => x.id === commentId)
    if (!c) throw new Error('That comment is gone')
    const { gh, threads } = await this.session(deskId, rootPath)
    const review = await this.pendingReview(gh, threads)
    const made = (await gh.api.mutate(ADD_THREAD, { review, path: c.path, line: c.line, body: c.text })) as { addPullRequestReviewThread: { thread: { id: string } | null } }
    const thread = made.addPullRequestReviewThread.thread
    // GitHub takes a comment only on a line of the diff
    if (!thread) throw new Error(`GitHub did not take a comment on ${c.path}:${c.line}; is that line part of the pull request's diff?`)
    await this.d.reviews.setLink(deskId, rootPath, 'github', commentId, thread.id)
  }

  async reply(deskId: string, rootPath: string, threadId: string, body: string): Promise<void> {
    if (!body.trim()) throw new Error('The reply is empty')
    const { gh, threads } = await this.session(deskId, rootPath)
    await gh.api.mutate(REPLY, { review: await this.pendingReview(gh, threads), thread: threadId, body })
  }

  async edit(deskId: string, rootPath: string, commentNodeId: string, body: string): Promise<void> {
    if (!body.trim()) throw new Error('The comment is empty')
    const { gh } = await this.session(deskId, rootPath)
    await gh.api.mutate(EDIT, { id: commentNodeId, body })
  }

  /** the Claude session of a comment: the one started before while its Tab is there, else a new one in its own Tab */
  async startSession(deskId: string, rootPath: string, commentId: string): Promise<{ tabId: string; paneId: string }> {
    const known = this.d.reviews.links(deskId, rootPath).sessions[commentId]
    if (known && (await this.d.hasTab(deskId, known.tabId))) return known
    const c: ReviewComment | undefined = (await this.d.reviews.state(deskId, rootPath)).comments.find((x) => x.id === commentId)
    if (!c) throw new Error('That comment is gone')
    const thread = await this.threads(deskId, rootPath).then((t) => t.byComment[commentId], () => undefined)
    const name = `Comment ${c.path.slice(c.path.lastIndexOf('/') + 1)}:${c.line}`
    const made = await this.d.spawn(deskId, rootPath, name, commentPrompt(c, thread))
    await this.d.reviews.setLink(deskId, rootPath, 'sessions', commentId, made)
    return made
  }
}
