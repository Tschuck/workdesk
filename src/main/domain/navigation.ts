import type { WorkDesk } from './types'

/** `⌘1…9`: the nth WorkDesk of the sidebar. */
export function deskAtShortcut(ordered: readonly WorkDesk[], n: number): WorkDesk | undefined {
  return n >= 1 && n <= 9 ? ordered[n - 1] : undefined
}

/**
 * While a drag is in progress the sidebar keeps the order it had at drag start, so rows do not
 * jump under the cursor when a Signal arrives. New WorkDesks are appended, removed ones dropped.
 */
export function freezeOrder<T extends { id: string }>(current: readonly T[], frozenIds: readonly string[] | null): T[] {
  if (!frozenIds) return [...current]
  const byId = new Map(current.map((d) => [d.id, d]))
  const kept = frozenIds.flatMap((id) => (byId.has(id) ? [byId.get(id)!] : []))
  return [...kept, ...current.filter((d) => !frozenIds.includes(d.id))]
}

/** a half of the window with two WorkDesks side by side */
export type Side = 'left' | 'right'
export type Sides = Partial<Record<Side, string>>

/**
 * Side by side, which half a WorkDesk opens on: the one asked for (a panel opens on its own half), else the half it is on
 * already, else the half the keys work in (`focused`). A WorkDesk is shown once: put on the other half, the two swap.
 */
export function placeOnSide(sides: Sides, id: string, side: Side | undefined, focused: string | undefined): Sides {
  const at: Side = side ?? (sides.left === id ? 'left' : sides.right === id ? 'right' : focused !== undefined && sides.right === focused ? 'right' : 'left')
  const other: Side = at === 'left' ? 'right' : 'left'
  return { ...sides, [at]: id, [other]: sides[other] === id ? sides[at] : sides[other] }
}
