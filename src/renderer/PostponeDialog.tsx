import { useState } from 'react'
import { postponeOptions, untilLabel } from '../main/domain/postpone'

/**
 * Asks until when a WorkDesk is put aside: a list of times with a search input (type "3" for 3 hours). When `running` of
 * them still run (terminals, editor), it then asks whether to park them too (`parkName` says which); `park` is the answer.
 */
export function PostponeDialog({ name, running = 0, parkName = `“${name}”`, onPick, onCancel }: { name: string; running?: number; parkName?: string; onPick: (until: number, park: boolean) => void; onCancel: () => void }) {
  const [now] = useState(() => Date.now())
  const [query, setQuery] = useState('')
  const [at, setAt] = useState(0)
  const [picked, setPicked] = useState<number>()
  const shown = postponeOptions(query, now)
  const cursor = Math.min(at, Math.max(shown.length - 1, 0))
  const pick = (until: number) => (running > 0 ? setPicked(until) : onPick(until, false))

  if (picked !== undefined) {
    return (
      <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onCancel()} onKeyDown={(e) => e.key === 'Escape' && onCancel()}>
        <div className="modal" role="dialog" aria-label={`Park ${name}`}>
          <h2>Park {parkName} too?</h2>
          <p className="hint">Postponed until {untilLabel(picked, now)}. Parking shuts down the terminals (and what runs in them) and its editor window to free memory; tabs, notes, branches and Claude sessions are kept.</p>
          <div className="modal-actions">
            <button onClick={() => onPick(picked, false)}>Keep running</button>
            <button className="primary" autoFocus onClick={() => onPick(picked, true)}>Park</button>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="modal-backdrop palette-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onCancel()}>
      <div className="modal palette" role="dialog" aria-label={`Postpone ${name}`}>
        <input
          autoFocus
          className="palette-input"
          placeholder={`Postpone “${name}” for…`}
          value={query}
          onChange={(e) => (setQuery(e.target.value), setAt(0))}
          onKeyDown={(e) => {
            if (e.key === 'Escape') onCancel()
            else if (e.key === 'Enter') shown[cursor] && pick(shown[cursor].until)
            else if (e.key === 'ArrowDown' || (e.ctrlKey && e.key === 'n')) setAt(Math.min(shown.length - 1, cursor + 1))
            else if (e.key === 'ArrowUp' || (e.ctrlKey && e.key === 'p')) setAt(Math.max(0, cursor - 1))
            else return
            e.preventDefault()
            e.stopPropagation()
          }}
        />
        <ul className="palette-list" role="listbox">
          {shown.map((o, i) => (
            <li key={o.label} role="option" aria-selected={i === cursor} className={i === cursor ? 'selected' : ''} onMouseMove={() => i !== cursor && setAt(i)} onClick={() => pick(o.until)}>
              <span className="palette-title">{o.label}</span>
              <span className="palette-hint">back {untilLabel(o.until, now)}</span>
            </li>
          ))}
          {shown.length === 0 && <li className="empty">Try a number of hours, like 3.</li>}
        </ul>
        <p className="hint">It comes back by itself, or at once when something needs you.</p>
      </div>
    </div>
  )
}
