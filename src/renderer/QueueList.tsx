import { useState } from 'react'
import type { QueueRow } from '../main/domain/queue'
import { ContextMenu } from './ContextMenu'
import { ICONS } from './Icons'

export type QueueAction = 'done' | 'later' | 'keep'

interface Props {
  rows: QueueRow[]
  activeId?: string
  onSelect: (deskId: string) => void
  /** Done (resolve the step, or mark the Signal read) or Later, then on to the next row; Keep makes a Signal the first Todo */
  onAct: (deskId: string, action: QueueAction) => void
}

const signalText = (s: NonNullable<QueueRow['signal']>) => `${s.type.replace(/-/g, ' ')}${s.message ? `: ${s.message}` : ''}`

/** The Queue in the left panel: one row per WorkDesk, what to do there next (a question that came in, then the next Todo). */
export function QueueList({ rows, activeId, onSelect, onAct }: Props) {
  const [menu, setMenu] = useState<{ x: number; y: number; row: QueueRow }>()
  if (rows.length === 0) return <p className="hint queue-empty">Nothing waits for you.</p>
  return (
    <>
      <ul className="desks queue">
        {rows.map((row) => {
          const { desk, signal, step, busy, skipped } = row
          return (
            <li
              key={desk.id}
              className={['desk', busy || skipped ? 'dimmed' : '', desk.id === activeId ? 'active' : ''].join(' ')}
              title={busy ? 'Claude works here' : skipped ? 'Put back with Later' : undefined}
              onMouseDown={(e) => e.button === 0 && onSelect(desk.id)}
              onContextMenu={(e) => (e.preventDefault(), setMenu({ x: e.clientX, y: e.clientY, row }))}
            >
              <div className="desk-row">
                <span className="queue-what">{signal ? signalText(signal) : step!.title}</span>
                {/* not the press of the whole row (that opens the WorkDesk) */}
                <span className="queue-actions" onMouseDown={(e) => e.stopPropagation()}>
                  <button type="button" className="icon-action" title={signal ? 'Mark read, next (⌘⇧⏎)' : 'Done, next (⌘⇧⏎)'} aria-label="Done, next" onClick={() => onAct(desk.id, 'done')}>{ICONS.check}</button>
                  <button type="button" className="icon-action" title="Later, next (⌘⇧L)" aria-label="Later, next" onClick={() => onAct(desk.id, 'later')}>{ICONS.clock}</button>
                </span>
              </div>
              <div className="queue-desk">
                {desk.name}
                {signal && step ? ` · next: ${step.title}` : ''}
                {busy ? ' · Claude works' : skipped ? ' · later' : ''}
              </div>
            </li>
          )
        })}
      </ul>
      {menu && (
        <ContextMenu
          x={menu.x}
          y={menu.y}
          onClose={() => setMenu(undefined)}
          items={[
            { label: menu.row.signal ? 'Mark read, next' : 'Done, next', onClick: () => onAct(menu.row.desk.id, 'done') },
            { label: 'Later, next', onClick: () => onAct(menu.row.desk.id, 'later') },
            ...(menu.row.signal ? [{ label: 'Keep as Todo', onClick: () => onAct(menu.row.desk.id, 'keep') }] : [])
          ]}
        />
      )}
    </>
  )
}
