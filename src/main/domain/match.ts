import { resolve, sep } from 'node:path'
import type { WorkDesk } from './types'

export interface CwdMatch {
  deskId: string
  /** worktree folder of the Branch the cwd lies in, when it lies in one */
  branchPath?: string
}

const inside = (dir: string, path: string): boolean => {
  const d = resolve(dir)
  const p = resolve(path)
  return p === d || p.startsWith(d.endsWith(sep) ? d : d + sep)
}

/** A hook event belongs to the WorkDesk whose folder holds the working directory. */
export function matchCwd(root: string, desks: readonly Pick<WorkDesk, 'id' | 'branches'>[], cwd: string): CwdMatch | undefined {
  const desk = desks.find((d) => inside(resolve(root, d.id), cwd))
  if (!desk) return undefined
  const branch = [...desk.branches].sort((a, b) => b.path.length - a.path.length).find((b) => inside(b.path, cwd))
  return { deskId: desk.id, branchPath: branch?.path }
}

/**
 * A hook event of a Claude in one of our terminals belongs to the WorkDesk the terminal is in (its tmux session `workdesk-<id>`),
 * also when it works in another WorkDesk's folder (its Tab was moved there); otherwise to the WorkDesk whose folder holds the cwd.
 */
export function matchHook(root: string, desks: readonly Pick<WorkDesk, 'id' | 'branches'>[], cwd: string, tmuxSession?: string): CwdMatch | undefined {
  const desk = tmuxSession?.startsWith('workdesk-') ? desks.find((d) => `workdesk-${d.id}` === tmuxSession) : undefined
  if (!desk) return matchCwd(root, desks, cwd)
  const branch = [...desk.branches].sort((a, b) => b.path.length - a.path.length).find((b) => inside(b.path, cwd))
  return { deskId: desk.id, branchPath: branch?.path }
}
