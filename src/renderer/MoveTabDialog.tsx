import { useEffect, useState } from 'react'
import type { DeskLayout } from '../main/domain/layout'
import { STATE_LABEL, type ClaudeRow } from '../main/domain/claude-overview'
import type { WorkDesk } from '../main/domain/types'
import { Modal } from './Modal'
import { cleanError } from './ProfilesSettings'

const runs = (d: WorkDesk) => d.presence !== 'parked' && d.presence !== 'planned'

/**
 * Move a Tab to another WorkDesk. Its terminals go along and keep running: a Claude in one of them goes on with its conversation
 * there, in the same folder. A WorkDesk whose terminals are not running cannot take running ones; start it first.
 */
export function MoveTabDialog({ desk, desks, tabName, terminals, onMove, onClose }: { desk: WorkDesk; desks: WorkDesk[]; tabName: string; terminals: string[]; onMove: (targetId: string) => Promise<DeskLayout>; onClose: () => void }) {
  const others = desks.filter((d) => d.id !== desk.id)
  const blocked = (d: WorkDesk) => runs(desk) && !runs(d) && terminals.length > 0
  const [picked, setPicked] = useState(() => others.find((d) => !blocked(d))?.id)
  const [claude, setClaude] = useState<ClaudeRow[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string>()
  const target = others.find((d) => d.id === picked)

  const panes = terminals.join(' ')
  useEffect(() => {
    const ids = panes.split(' ').filter(Boolean)
    if (ids.length > 0) void window.workdesk.claudeOverview().then((rows) => setClaude(rows.filter((r) => r.deskId === desk.id && ids.includes(r.paneId))), () => undefined)
  }, [desk.id, panes])

  const move = async () => {
    if (!picked) return
    setBusy(true)
    setError(undefined)
    try {
      await onMove(picked)
      onClose()
    } catch (e) {
      setError(cleanError(e))
      setBusy(false)
    }
  }

  return (
    <Modal title={`Move “${tabName}” to another WorkDesk`} submitLabel={target ? `Move to ${target.name}` : 'Move'} busy={busy} error={error} canSubmit={!!target && !blocked(target)} onClose={onClose} onSubmit={() => void move()}>
      {others.length === 0 ? (
        <p className="hint">There is no other WorkDesk.</p>
      ) : (
        <>
          <ul className="combine-list">
            {others.map((d) => (
              <li key={d.id}>
                <label className="check" title={blocked(d) ? `Start ${d.name} first: its terminals are not running` : undefined}>
                  <input type="radio" name="move-tab-target" checked={picked === d.id} disabled={blocked(d)} onChange={() => setPicked(d.id)} />
                  <span className="combine-name">{d.name}</span>
                  <span className="hint">{d.presence === 'parked' ? 'parked' : d.presence === 'planned' ? 'planned' : d.presence === 'active' ? 'open' : ''}{blocked(d) ? ' · start it first' : ''}</span>
                </label>
              </li>
            ))}
          </ul>
          {claude.length > 0 ? (
            <p className="hint">
              Claude runs in this tab ({claude.map((r) => STATE_LABEL[r.state]).join(', ')}). Its conversation moves along and keeps running, in the folder it works in; from now on its
              Signals, the Claude overview and the resume after parking belong to {target?.name ?? 'the other WorkDesk'}. If that folder is a branch folder of “{desk.name}”, clearing “{desk.name}” removes it.
            </p>
          ) : terminals.length > 0 ? (
            <p className="hint">Its terminals move along and keep running, in the folders they are in.</p>
          ) : null}
        </>
      )}
    </Modal>
  )
}
