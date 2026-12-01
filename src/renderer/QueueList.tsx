import { useEffect, useRef, useState } from 'react'
import { agoLabel, STATE_LABEL } from '../main/domain/claude-overview'
import type { QueueEntry, QueueGroup, QueueStop } from '../main/domain/queue'
import { ContextMenu } from './ContextMenu'
import { ICONS } from './Icons'

export type QueueAction = 'done' | 'later' | 'keep'

interface Props {
  groups: QueueGroup[]
  /** the WorkDesk on screen, and the entry the Queue opened in it */
  activeDeskId?: string
  activeKey?: string
  /** open the WorkDesk of the entry (a Claude session: its tab) */
  onOpen: (stop: QueueStop) => void
  /** open a WorkDesk with nothing left in the Queue */
  onOpenDesk: (deskId: string) => void
  /** Done (tick the step, or read the Signal) or Later, then on to the next entry; Keep makes a Signal the first Todo */
  onAct: (stop: QueueStop, action: QueueAction) => void
}

const signalText = (s: { type: string; message?: string }) => `${s.type.replace(/-/g, ' ')}${s.message ? `: ${s.message}` : ''}`

function entryText(e: QueueEntry, now: number): { what: string; detail?: string } {
  if (e.kind === 'step') return { what: e.step.title }
  if (e.kind === 'signal') return { what: signalText(e.signal) }
  const { session } = e
  const message = session.message ?? e.signal?.message
  return {
    what: `Claude · ${session.tabName ?? 'terminal'}`,
    detail: `${STATE_LABEL[session.state]}${session.state === 'working' ? ` · ${agoLabel(session.since, now)}` : message ? `: ${message}` : ''}`
  }
}

/** The Queue in the left panel: per WorkDesk its Claude sessions (asking, finished, working), its other Signals and its checklist, the next Todo to do in it. */
export function QueueList({ groups, activeDeskId, activeKey, onOpen, onOpenDesk, onAct }: Props) {
  const [menu, setMenu] = useState<{ x: number; y: number; stop: QueueStop }>()
  const list = useRef<HTMLDivElement>(null)
  const isActive = (group: QueueGroup, entry: QueueEntry) => group.desk.id === activeDeskId && (entry.key === activeKey || (!activeKey && entry === group.entries.find((e) => e.needsYou)))
  const activeGroup = groups.find((g) => g.desk.id === activeDeskId)
  const activeRow = activeGroup?.entries.find((e) => isActive(activeGroup, e))?.key
  // the entry you are at stays in view, also when a ticked Todo moves the next one down; not on every poll, so you can scroll away
  useEffect(() => {
    list.current?.querySelector('.desk.active')?.scrollIntoView({ block: 'nearest' })
  }, [activeDeskId, activeRow])
  if (groups.length === 0) return <p className="hint queue-empty">Nothing waits for you.</p>
  const now = Date.now()
  const canKeep = (e: QueueEntry) => (e.kind === 'signal' ? true : e.kind === 'session' && !!(e.session.message ?? e.signal?.message))
  const row = (group: QueueGroup, entry: QueueEntry) => {
    const stop = { group, entry }
    const { what, detail } = entryText(entry, now)
    return (
      <li
        key={entry.key}
        className={['desk', entry.needsYou ? '' : 'dimmed', isActive(group, entry) ? 'active' : '', entry.kind === 'session' ? `claude-${entry.session.state}` : ''].join(' ')}
        title={entry.needsYou ? undefined : 'Claude works here: you wait for it'}
        onMouseDown={(e) => e.button === 0 && onOpen(stop)}
        onContextMenu={(e) => (e.preventDefault(), setMenu({ x: e.clientX, y: e.clientY, stop }))}
      >
        <div className="desk-row">
          {entry.kind === 'step' && <span className="queue-tick" />}
          <span className="queue-what">{what}</span>
          {entry.needsYou && (
            // not the press of the whole row (that opens the WorkDesk)
            <span className="queue-actions" onMouseDown={(e) => e.stopPropagation()}>
              <button type="button" className="icon-action" title={entry.kind === 'step' ? 'Done, next (⌘⇧⏎)' : 'Seen, next (⌘⇧⏎)'} aria-label="Done, next" onClick={() => onAct(stop, 'done')}>{ICONS.check}</button>
              <button type="button" className="icon-action" title="This WorkDesk later, next (⌘⇧L)" aria-label="Later, next" onClick={() => onAct(stop, 'later')}>{ICONS.clock}</button>
            </span>
          )}
        </div>
        {detail && <div className="queue-detail">{detail}</div>}
      </li>
    )
  }
  return (
    <>
      <div className="queue" ref={list}>
        {groups.map((group) => (
          <div key={group.desk.id} className={'queue-group' + (group.busy || group.skipped ? ' dimmed' : '') + (group.done ? ' done' : '') + (group.desk.id === activeDeskId ? ' active' : '')}>
            <div className="queue-desk">
              <span className="queue-desk-name">
                {group.desk.name}
                {group.done ? ' · all done' : group.skipped ? ' · later' : group.busy ? ' · Claude works' : ''}
              </span>
              {group.doneToday > 0 && <span className="queue-done-today" title="Todos ticked off here today">{ICONS.check}{group.doneToday} today</span>}
            </div>
            <ul className="desks">
              {group.entries.filter((e) => e.kind !== 'step').map((e) => row(group, e))}
              {group.checklist.map((t) => {
                const step = group.entries.find((e) => e.kind === 'step' && e.step.id === t.id)
                if (step) return row(group, step)
                // the ticked ones before and the open ones after the next step: only shown, a press opens the WorkDesk
                const open = group.entries.find((e) => e.kind === 'step') ?? group.entries[0]
                return (
                  <li key={`c:${t.id}`} className={'desk queue-todo' + (t.resolved ? ' done' : '')} onMouseDown={(e) => e.button === 0 && (open ? onOpen({ group, entry: open }) : onOpenDesk(group.desk.id))}>
                    <div className="desk-row">
                      <span className="queue-tick">{t.resolved && ICONS.check}</span>
                      <span className="queue-what">{t.title}</span>
                    </div>
                  </li>
                )
              })}
            </ul>
          </div>
        ))}
      </div>
      {menu && (
        <ContextMenu
          x={menu.x}
          y={menu.y}
          onClose={() => setMenu(undefined)}
          items={[
            ...(menu.stop.entry.needsYou ? [{ label: menu.stop.entry.kind === 'step' ? 'Done, next' : 'Seen, next', onClick: () => onAct(menu.stop, 'done') }] : []),
            { label: 'This WorkDesk later, next', onClick: () => onAct(menu.stop, 'later') },
            ...(canKeep(menu.stop.entry) ? [{ label: 'Keep as Todo', onClick: () => onAct(menu.stop, 'keep') }] : [])
          ]}
        />
      )}
    </>
  )
}
