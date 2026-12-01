import type { WorkDesk } from '../domain/types'
import { matchesRepo, parsePrId } from './github/api'
import type { Candidate } from './source'

/** Where WorkDesk remembers the pull requests it started a review WorkDesk for by itself, so a cleared one does not come back. */
export const AUTO_REVIEW_ID = 'github-auto-reviews'

/**
 * The review requests to start a WorkDesk for by itself: of a repository whose Project has it switched on, not a draft or a dependency update,
 * in no WorkDesk yet, and not started by itself before (you may have cleared it since).
 */
export function autoReviewPicks(asked: readonly Candidate[], projects: readonly { url?: string; autoReviewDesks?: boolean }[], desks: readonly WorkDesk[], started: readonly string[]): Candidate[] {
  const on = projects.filter((p) => p.autoReviewDesks && p.url)
  const held = new Set(desks.flatMap((d) => [...(d.items ?? []).filter((i) => i.kind === 'pr').map((i) => i.id), ...(d.reviews ?? []).map((r) => `${r.owner}/${r.repo}#${r.number}`)]))
  return asked.filter((c) => {
    if (c.draft || c.dependencyUpdate || held.has(c.id) || started.includes(c.id)) return false
    const { owner, repo } = parsePrId(c.id)
    return on.some((p) => matchesRepo(p.url!, owner, repo))
  })
}
