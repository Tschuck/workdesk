import { useEffect, useState } from 'react'
import { dayReport } from '../main/domain/day'
import type { DeskEvent } from '../main/domain/events'
import { dayKey, formatDuration } from '../main/domain/time-tracking'
import type { Todo } from '../main/domain/types'
import { ICONS } from './Icons'
import { useTimeLog } from './TimeSpent'
import './time.css'

const clock = (ms: number): string => new Date(ms).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })

function dayLabel(day: string, today: string): string {
  if (day === today) return 'Today'
  if (day === dayKey(Date.now() - 86_400_000)) return 'Yesterday'
  return new Date(`${day}T12:00:00`).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'short' })
}

/** The Day page: what was achieved on a day, and per WorkDesk worked in its time, the Todos ticked off and what happened there. */
export function DayView({ desks, todos, openDesk }: { desks: { id: string; name: string }[]; todos: Todo[]; openDesk: (id: string) => void }) {
  const log = useTimeLog()
  const [offset, setOffset] = useState(0)
  const [archived, setArchived] = useState<Todo[]>([])
  const [events, setEvents] = useState<Record<string, DeskEvent[]>>({})
  const today = dayKey(Date.now())
  // noon of the day `offset` days back: no daylight saving change moves it to another day
  const day = dayKey(new Date(`${today}T12:00:00`).getTime() + offset * 86_400_000)

  useEffect(() => {
    void window.workdesk.archivedTodos().then(setArchived, () => undefined)
  }, [])
  useEffect(() => {
    let live = true
    const load = () => void window.workdesk.dayEvents(day).then((e) => live && setEvents(e), () => undefined)
    load()
    const t = setInterval(load, 60_000)
    return () => {
      live = false
      clearInterval(t)
    }
  }, [day])

  // Todos resolved on an earlier day are in the archive (except those of a WorkDesk)
  const known = new Set(todos.map((t) => t.id))
  const r = dayReport(day, desks, [...todos, ...archived.filter((t) => !known.has(t.id))], events, log)
  const nameOf = (id?: string) => desks.find((d) => d.id === id)?.name

  return (
    <section className="time-page day-page">
      <div className="time-head">
        <span className="time-nav">
          <button aria-label="The day before" title="The day before" onClick={() => setOffset(offset - 1)}>◀</button>
          <strong>{dayLabel(day, today)}</strong>
          <button aria-label="The next day" title="The next day" disabled={offset >= 0} onClick={() => setOffset(offset + 1)}>▶</button>
          {offset !== 0 && <button className="link-btn" onClick={() => setOffset(0)}>Today</button>}
        </span>
      </div>

      <div className="time-totals">
        <span>Worked <strong>{formatDuration(r.seconds)}</strong></span>
        <span>Todos done <strong>{r.done.length}</strong></span>
        <span>WorkDesks <strong>{r.desks.length}</strong></span>
        <span title="Claude sessions that finished in these WorkDesks">Claude finished <strong>{r.finished}</strong></span>
        <span title="Pull requests whose Approve step you ticked">Approved <strong>{r.reviewed}</strong></span>
      </div>

      <h3>Achieved</h3>
      {r.done.length === 0 ? (
        <p className="hint">No Todo ticked off on this day.</p>
      ) : (
        <ul className="day-done">
          {r.done.map((t) => (
            <li key={t.id}>
              <span className="day-tick">{ICONS.check}</span>
              <span className="day-title">{t.title}</span>
              {nameOf(t.deskId) && <span className="day-where">{nameOf(t.deskId)}</span>}
              <span className="day-at">{clock(t.resolvedAt!)}</span>
            </li>
          ))}
        </ul>
      )}

      <h3>WorkDesks</h3>
      {r.desks.length === 0 && <p className="hint">No WorkDesk worked in on this day.</p>}
      {r.desks.map((d) => (
        <div key={d.deskId} className="day-desk">
          <div className="day-desk-head">
            <button className="link-btn" title="Open this WorkDesk" onClick={() => openDesk(d.deskId)}>{d.name}</button>
            <span className="day-at">
              {[d.finished > 0 && `Claude finished ${d.finished}×`, d.asked > 0 && `asked ${d.asked}×`, d.seconds > 0 && formatDuration(d.seconds)].filter(Boolean).join(' · ')}
            </span>
          </div>
          <ul className="day-lines">
            {d.done.map((t) => (
              <li key={t.id} className="done">
                <span className="day-tick">{ICONS.check}</span>
                <span className="day-title">{t.title}</span>
                <span className="day-at">{clock(t.resolvedAt!)}</span>
              </li>
            ))}
            {d.events.map((e, i) => (
              <li key={i}>
                <span className="day-tick" />
                <span className="day-title">{e.text}</span>
                <span className="day-at">{clock(e.at)}</span>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </section>
  )
}
