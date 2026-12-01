import { buildDeskTree, flattenBranches } from './tree'
import type { BranchWorktree, WorkDesk } from './types'

export interface RestackStep {
  project: string
  branch: string
  onto: string
}

const safeKey = (key: string): string => key.trim().replace(/\s+/g, '-').replace(/[^A-Za-z0-9._-]/g, '').replace(/^[-.]+|[-.]+$/g, '').replace(/\.\.+/g, '.')

/** What a branch is about, from a ticket title: `Prüfe x5c-Kontext!` is `pruefe-x5c-kontext`, cut at a word to at most 40 characters. */
export function branchSlug(text: string, key = ''): string {
  const words = text
    .trim()
    .replace(new RegExp(`^\\[?${key.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\]?[\\s:_-]*`, 'i'), '')
    .replace(/ä/gi, 'ae').replace(/ö/gi, 'oe').replace(/ü/gi, 'ue').replace(/ß/g, 'ss')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean)
  let slug = ''
  for (const w of words) {
    const next = slug ? `${slug}-${w}` : w
    if (next.length > 40) return slug || w.slice(0, 40)
    slug = next
  }
  return slug
}

/** Branch name of a Ticket WorkDesk: `feature/OITA-1234-what-it-is-about`, the key and what the ticket title says. */
export function ticketBranchName(key: string, title: string): string {
  const k = safeKey(key)
  if (!k) throw new Error(`"${key}" cannot be used as a branch name`)
  const about = branchSlug(title, key)
  if (!about) throw new Error(`Say what the branch of ${k} is about: feature/${k}-what-it-is-about`)
  return `feature/${k}-${about}`
}

/** A branch for a ticket names the key and what it is about (`feature/OITA-1234-x5c-context`), not only the key. */
export function isTicketBranchName(name: string, key: string): boolean {
  const k = safeKey(key).toLowerCase()
  const rest = name.trim().toLowerCase().split('/').pop() ?? ''
  return !!k && rest.startsWith(`${k}-`) && /[a-z0-9]/.test(rest.slice(k.length + 1))
}

/** The Pull Request of a Branch targets the Branch it is based on, else the default branch. */
export function prBase(branch: Pick<BranchWorktree, 'base'>): string | undefined {
  return branch.base
}

/** Branches of a WorkDesk in Stack order: every Branch comes after its base. */
export function stackOrder(desk: Pick<WorkDesk, 'branches'>): BranchWorktree[] {
  return buildDeskTree(desk).flatMap((p) => flattenBranches(p.branches).map((n) => n.branch))
}

/** Which Branches have to be rebased, given which (base, branch) pairs are out of line. */
export function restackSteps(desk: Pick<WorkDesk, 'branches'>, behind: (b: BranchWorktree) => boolean): RestackStep[] {
  const stale = new Set<string>()
  const steps: RestackStep[] = []
  for (const b of stackOrder(desk)) {
    if (!b.base) continue
    // a rebased base moves, so everything above it has to follow
    if (stale.has(`${b.project}/${b.base}`) || behind(b)) {
      stale.add(`${b.project}/${b.branch}`)
      steps.push({ project: b.project, branch: b.branch, onto: b.base })
    }
  }
  return steps
}
