import { useState } from 'react'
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

/** The Queue in the left panel: per WorkDesk its Claude sessions (asking, finished, working), its other Signals and its next Todo. */
export function QueueList({ groups, activeDeskId, activeKey, onOpen, onAct }: Props) {
  const [menu, setMenu] = useState<{ x: number; y: number; stop: QueueStop }>()
  if (groups.length === 0) return <p className="hint queue-empty">Nothing waits for you.</p>
  const now = Date.now()
  const canKeep = (e: QueueEntry) => (e.kind === 'signal' ? true : e.kind === 'session' && !!(e.session.message ?? e.signal?.message))
  return (
    <>
      <div className="queue">
        {groups.map((group) => (
          <div key={group.desk.id} className={'queue-group' + (group.busy || group.skipped ? ' dimmed' : '') + (group.desk.id === activeDeskId ? ' active' : '')}>
            <div className="queue-desk">
              {group.desk.name}
              {group.skipped ? ' · later' : group.busy ? ' · Claude works' : ''}
            </div>
            <ul className="desks">
              {group.entries.map((entry) => {
                const stop = { group, entry }
                const { what, detail } = entryText(entry, now)
                const active = group.desk.id === activeDeskId && (entry.key === activeKey || (!activeKey && entry === group.entries.find((e) => e.needsYou)))
                return (
                  <li
                    key={entry.key}
                    className={['desk', entry.needsYou ? '' : 'dimmed', active ? 'active' : '', entry.kind === 'session' ? `claude-${entry.session.state}` : ''].join(' ')}
                    title={entry.needsYou ? undefined : 'Claude works here: you wait for it'}
                    onMouseDown={(e) => e.button === 0 && onOpen(stop)}
                    onContextMenu={(e) => (e.preventDefault(), setMenu({ x: e.clientX, y: e.clientY, stop }))}
                  >
                    <div className="desk-row">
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
