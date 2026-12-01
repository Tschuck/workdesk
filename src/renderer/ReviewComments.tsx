import { useEffect, useState } from 'react'
import type { FileRoot } from '../main/files'
import { renderMarkdown, type ReviewComment } from '../main/domain/local-review'
import type { PrThread } from '../main/domain/pr-threads'
import type { ClaudeState } from '../main/domain/claude-overview'
import type { ReviewState } from '../main/review-service'
import type { CommentThreads } from '../main/review-threads'
import type { DiffRequest } from './DiffView'
import { ICONS, IconButton } from './Icons'
import { ContextMenu, type MenuItem } from './ContextMenu'
import { useOpenLink } from './OpenLink'
import { cleanError, isGitRoot, notifyGitChanged, useGitTick } from './git-state'

/** the Claude session of a comment, shown next to the diff */
export interface CommentSession {
  key: string
  paneId: string
  cwd: string
}

const keyOf = (root: string, id: string) => `${root}\u0000${id}`
const STATE_LABEL: Record<ClaudeState, string> = { working: 'Claude works', waiting: 'Claude waits for you', finished: 'Claude finished', idle: 'Claude idle' }

/** A GitHub thread: its comments (yours can be changed) and a reply, both into your pending review. */
function Thread({ deskId, root, thread, same, run }: { deskId: string; root: string; thread: PrThread; same?: string; run: (what: Promise<unknown>) => Promise<boolean> }) {
  const api = window.workdesk
  const [editing, setEditing] = useState<{ id: string; text: string }>()
  const [reply, setReply] = useState<string>()
  return (
    <ul className="rv-thread">
      {/* the first comment is the local one sent to GitHub: shown once, above */}
      {thread.comments.filter((c, i) => !(i === 0 && same !== undefined && c.body.trim() === same.trim())).map((c) => (
        <li key={c.id} className={c.pending ? 'pending' : ''}>
          <span className="rv-thread-who">
            {c.author}
            {c.pending && <span className="chip small" title="In your pending review: only you see it until you submit the review on GitHub">draft</span>}
            {c.editable && editing?.id !== c.id && <button type="button" className="rv-link" onClick={() => setEditing({ id: c.id, text: c.body })}>Edit</button>}
          </span>
          {editing?.id === c.id ? (
            <>
              <textarea autoFocus rows={Math.min(12, Math.max(3, editing.text.split('\n').length + 1))} value={editing.text} onChange={(e) => setEditing({ ...editing, text: e.target.value })} onKeyDown={(e) => e.key === 'Escape' && setEditing(undefined)} />
              <div className="rv-comment-buttons">
                <button type="button" className="primary" disabled={!editing.text.trim()} onClick={() => void run(api.reviewEditRemote(deskId, root, c.id, editing.text)).then((ok) => ok && setEditing(undefined))}>Save on GitHub</button>
                <button type="button" onClick={() => setEditing(undefined)}>Cancel</button>
              </div>
            </>
          ) : (
            <>
              <div className="rv-comment-text">{c.body}</div>
            </>
          )}
        </li>
      ))}
      <li>
        {reply === undefined ? (
          <button type="button" className="rv-link" title="A reply in this thread, into your pending review" onClick={() => setReply('')}>+ Reply</button>
        ) : (
          <>
            <textarea autoFocus rows={3} placeholder="Reply …" value={reply} onChange={(e) => setReply(e.target.value)} onKeyDown={(e) => e.key === 'Escape' && setReply(undefined)} />
            <div className="rv-comment-buttons">
              <button type="button" className="primary" disabled={!reply.trim()} onClick={() => void run(api.reviewReply(deskId, root, thread.id, reply)).then((ok) => ok && setReply(undefined))}>Add to review</button>
              <button type="button" onClick={() => setReply(undefined)}>Cancel</button>
            </div>
          </>
        )}
      </li>
    </ul>
  )
}

/**
 * Review: all line comments of the review in one list: open one in the diff, change its text, delete it, copy them all as markdown. They are kept in `.review/comments.json`.
 * A comment that is on the branch's pull request shows its GitHub thread under it; each comment can get a Claude session of its own.
 */
export function ReviewComments({ deskId, roots, onDiff, session, onSession }: { deskId: string; roots: FileRoot[]; onDiff: (req: DiffRequest) => void; session?: CommentSession; onSession: (s: CommentSession | undefined) => void }) {
  const api = window.workdesk
  const openLink = useOpenLink()
  const tick = useGitTick()
  const git = roots.filter(isGitRoot)
  const [states, setStates] = useState<Record<string, ReviewState>>({})
  const [editing, setEditing] = useState<{ root: string; id: string; text: string }>()
  // a comment on the review as a whole: being written
  const [adding, setAdding] = useState<{ root: string; text: string }>()
  const [message, setMessage] = useState<{ text: string; error?: boolean }>()
  // the GitHub threads per Branch folder: read when the list opens and after a change here (each read is a call to GitHub)
  const [threads, setThreads] = useState<Record<string, CommentThreads>>({})
  const [threadsTick, setThreadsTick] = useState(0)
  // the state of the comments' Claude sessions, by Tab
  const [claude, setClaude] = useState<Record<string, ClaudeState>>({})
  // the sessions of all open comments are being started
  const [startingAll, setStartingAll] = useState(false)

  useEffect(() => {
    let live = true
    void Promise.all(git.map(async (r) => [r.path, await api.reviewState(deskId, r.path)] as const)).then(
      (all) => live && setStates(Object.fromEntries(all)),
      (e) => live && setMessage({ text: cleanError(e), error: true })
    )
    return () => {
      live = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [api, deskId, tick, git.map((r) => r.path).join('\u0000')])

  useEffect(() => {
    let live = true
    void Promise.all(git.map(async (r) => [r.path, await api.reviewThreads(deskId, r.path)] as const)).then((all) => live && setThreads(Object.fromEntries(all)), () => undefined)
    return () => {
      live = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [api, deskId, threadsTick, git.map((r) => r.path).join('\u0000')])

  useEffect(() => {
    let live = true
    const look = () => void api.claudeOverview().then((rows) => live && setClaude(Object.fromEntries(rows.filter((r) => r.deskId === deskId && r.tabId).map((r) => [r.tabId!, r.state]))), () => undefined)
    look()
    const timer = setInterval(look, 3000)
    return () => ((live = false), clearInterval(timer))
  }, [api, deskId])

  const fail = (e: unknown) => setMessage({ text: cleanError(e), error: true })
  /** a change on GitHub: the threads are read again after it */
  const remote = (what: Promise<unknown>): Promise<boolean> =>
    what.then(
      () => (setThreadsTick((n) => n + 1), true),
      (e) => (fail(e), false)
    )
  const total = git.reduce((n, r) => n + (states[r.path]?.comments.length ?? 0) + (states[r.path]?.notes.length ?? 0), 0)
  const sessionOf = (root: string, id: string) => threads[root]?.sessions[id]

  const open = (root: FileRoot, c: ReviewComment) => {
    const entry = states[root.path]?.entries.find((e) => e.path === c.path)
    onDiff({ path: `${root.path}/${c.path}`, rootPath: root.path, mode: 'review', oldPath: entry?.oldPath, baseLabel: states[root.path]?.base, line: c.line })
    const s = sessionOf(root.path, c.id)
    onSession(s ? { key: keyOf(root.path, c.id), paneId: s.paneId, cwd: root.path } : undefined)
  }
  const startClaude = async (root: string, id: string): Promise<void> => {
    const made = await api.reviewCommentSession(deskId, root, id)
    setThreads((t) => (t[root] ? { ...t, [root]: { ...t[root], sessions: { ...t[root].sessions, [id]: made } } } : t))
    onSession({ key: keyOf(root, id), paneId: made.paneId, cwd: root })
  }

  // all at once: every open comment gets its Claude, side by side (they work in the same folder); started one by one, so each link is written
  const startAll = async () => {
    setStartingAll(true)
    try {
      for (const c of openComments) await startClaude(c.root, c.id)
    } catch (e) {
      fail(e)
    } finally {
      setStartingAll(false)
    }
  }
  const openComments = git.flatMap((r) => (states[r.path]?.comments ?? []).filter((c) => !c.resolved).map((c) => ({ root: r.path, id: c.id })))

  const copy = () => {
    const parts = git
      .filter((r) => (states[r.path]?.comments.length ?? 0) + (states[r.path]?.notes.length ?? 0) > 0)
      .map((r) => (git.length > 1 ? `# ${r.label}\n\n` : '') + renderMarkdown(states[r.path].comments, states[r.path].base, states[r.path].notes))
    const text = parts.length > 0 ? parts.join('\n') : renderMarkdown([])
    void api.writeClipboard(text).then(() => setMessage({ text: `${total} comment${total === 1 ? '' : 's'} copied as markdown.` }), fail)
  }
  const save = (root: string, note = false) => {
    if (!editing || !editing.text.trim()) return
    // sent to GitHub as it was: the comment there changes with it
    const old = states[root]?.comments.find((c) => c.id === editing.id)?.text
    const first = note ? undefined : threads[root]?.byComment[editing.id]?.comments[0]
    const there = first?.editable && old !== undefined && first.body.trim() === old.trim() ? first.id : undefined
    void (note ? api.reviewUpdateNote : api.reviewUpdateComment)(deskId, root, editing.id, editing.text)
      .then(() => (there ? remote(api.reviewEditRemote(deskId, root, there, editing.text)) : undefined))
      .then(() => (setEditing(undefined), notifyGitChanged()), fail)
  }
  // the ⋯ menu (and right-click) of a comment
  const [menu, setMenu] = useState<{ x: number; y: number; items: MenuItem[] }>()
  const showMenu = (e: React.MouseEvent, items: MenuItem[]) => {
    e.preventDefault()
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect()
    setMenu({ x: e.type === 'contextmenu' ? e.clientX : r.left, y: e.type === 'contextmenu' ? e.clientY : r.bottom, items })
  }

  if (git.length === 0) return <p className="hint side-note">No Branch folder to review.</p>
  return (
    <div className="rv-comments">
      <div className="rv-comments-head">
        <span className="hint">{total} comment{total === 1 ? '' : 's'}</span>
        <span className="file-spacer" />
        <button type="button" title="A comment on the review as a whole, not on a line" onClick={() => setAdding({ root: git[0].path, text: '' })}>Add a general comment</button>
        <button type="button" disabled={total === 0} title="Put all comments on the clipboard, one heading per path:line" onClick={copy}>Copy as markdown</button>
        <button
          type="button"
          disabled={total === 0}
          onClick={() => window.confirm(`Delete all ${total} review comments?`) && void Promise.all(git.map((r) => api.reviewClearComments(deskId, r.path))).then(notifyGitChanged, fail)}
        >
          Clear all
        </button>
        <button type="button" disabled={openComments.length === 0 || startingAll} title="Each open comment gets a Claude of its own, all at once (a comment that has one keeps it). They work in the same folder; nothing is committed." onClick={() => void startAll()}>
          {startingAll ? 'Starting…' : 'Address all with Claude'}
        </button>
        <button type="button" title="Read the threads of the pull request again" onClick={() => setThreadsTick((n) => n + 1)}>Reload GitHub</button>
      </div>
      {message && <p className={message.error ? 'error-text' : 'hint'} onClick={() => setMessage(undefined)}>{message.text}</p>}
      {adding && (
        <div className="rv-comment">
          <span className="rv-comment-where">General comment</span>
          {git.length > 1 && (
            <select value={adding.root} onChange={(e) => setAdding({ ...adding, root: e.target.value })} aria-label="Branch folder">
              {git.map((r) => (
                <option key={r.path} value={r.path}>{r.label}</option>
              ))}
            </select>
          )}
          <textarea
            autoFocus
            rows={4}
            placeholder="About the review as a whole …"
            value={adding.text}
            onChange={(e) => setAdding({ ...adding, text: e.target.value })}
            onKeyDown={(e) => {
              if (e.key === 'Escape') setAdding(undefined)
              else if (e.key === 'Enter' && (e.metaKey || e.ctrlKey) && adding.text.trim()) (e.preventDefault(), void api.reviewAddNote(deskId, adding.root, adding.text).then(() => (setAdding(undefined), notifyGitChanged()), fail))
            }}
          />
          <div className="rv-comment-buttons">
            <button type="button" className="primary" disabled={!adding.text.trim()} onClick={() => void api.reviewAddNote(deskId, adding.root, adding.text).then(() => (setAdding(undefined), notifyGitChanged()), fail)}>Save</button>
            <button type="button" onClick={() => setAdding(undefined)}>Cancel</button>
          </div>
        </div>
      )}
      {total === 0 && !adding && <p className="hint side-note">No comments yet. Click the gutter of a line in a diff to leave one, or add a general comment.</p>}
      {git.map((root) => {
        const comments = [...(states[root.path]?.comments ?? [])].sort((a, b) => a.path.localeCompare(b.path) || a.line - b.line)
        const notes = states[root.path]?.notes ?? []
        const th = threads[root.path]
        if (comments.length === 0 && notes.length === 0 && !th?.alone.length) return null
        return (
          <section key={root.path} className="rv-comments-root">
            {git.length > 1 && <h4>{root.label}</h4>}
            {th?.error && <p className="hint side-note" title={th.error}>Not read from GitHub: {th.error}</p>}
            {th?.pr && (
              <p className="hint side-note rv-pr-note">
                Pull request <a href={th.pr.url} onClick={(e) => (e.preventDefault(), openLink(th.pr!.url))}>#{th.pr.number}</a>: what you send or reply goes into your pending review, submit it on GitHub.
              </p>
            )}
            <ul>
              {notes.map((n) => {
                const mine = editing?.id === n.id
                return (
                  <li key={n.id} className="rv-comment">
                    <span className="rv-comment-where">General</span>
                    {mine ? (
                      <>
                        <textarea
                          autoFocus
                          rows={Math.min(14, Math.max(3, editing!.text.split('\n').length + 1))}
                          value={editing!.text}
                          onChange={(e) => setEditing({ ...editing!, text: e.target.value })}
                          onKeyDown={(e) => {
                            if (e.key === 'Escape') setEditing(undefined)
                            else if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) (e.preventDefault(), save(root.path, true))
                          }}
                        />
                        <div className="rv-comment-buttons">
                          <button type="button" className="primary" disabled={!editing!.text.trim()} onClick={() => save(root.path, true)}>Save</button>
                          <button type="button" onClick={() => setEditing(undefined)}>Cancel</button>
                        </div>
                      </>
                    ) : (
                      <>
                        <div className="rv-comment-text">{n.text}</div>
                        <div className="rv-comment-buttons">
                          <button type="button" onClick={() => setEditing({ root: root.path, id: n.id, text: n.text })}>Edit</button>
                          <button type="button" onClick={() => void api.reviewRemoveNote(deskId, root.path, n.id).then(notifyGitChanged, fail)}>Delete</button>
                        </div>
                      </>
                    )}
                  </li>
                )
              })}
              {comments.map((c) => {
                const mine = editing?.id === c.id
                const thread = th?.byComment[c.id]
                const s = sessionOf(root.path, c.id)
                const state = s ? claude[s.tabId] : undefined
                const shown = session?.key === keyOf(root.path, c.id)
                const resolve = () => void api.reviewResolveComment(deskId, root.path, c.id, !c.resolved).then(notifyGitChanged, fail)
                const claudeFor = () => (open(root, c), void startClaude(root.path, c.id).catch(fail))
                const items: MenuItem[] = [
                  { label: c.resolved ? 'Reopen' : 'Resolve', onClick: resolve },
                  { label: s ? 'Show Claude session' : 'Address with Claude', onClick: claudeFor },
                  { label: 'Edit', onClick: () => setEditing({ root: root.path, id: c.id, text: c.text }) },
                  ...(th?.pr && !thread ? [{ label: 'Send to PR (pending review)', onClick: () => void remote(api.reviewSendComment(deskId, root.path, c.id)) }] : []),
                  { label: 'Delete', onClick: () => void api.reviewRemoveComment(deskId, root.path, c.id).then(notifyGitChanged, fail) }
                ]
                return (
                  <li key={c.id} className={'rv-comment' + (c.resolved ? ' resolved' : '') + (shown ? ' current' : '')} onContextMenu={(e) => showMenu(e, items)}>
                    <div className="rv-comment-top">
                      <span className="rv-sync" title={thread ? 'On the pull request too' : 'Only here'}>{thread ? ICONS.synced : ICONS.local}</span>
                      <button type="button" className="rv-comment-where" title={`${c.path}:${c.line}: show it in the diff`} onClick={() => open(root, c)}>
                        {c.path.slice(c.path.lastIndexOf('/') + 1)}<span className="rv-comment-line">:{c.line}</span>
                        <span className="rv-comment-dir">{c.path.slice(0, Math.max(0, c.path.lastIndexOf('/')))}</span>
                      </button>
                      <span className="rv-comment-actions">
                        <IconButton icon="check" title={c.resolved ? 'Open it again' : 'Tick it off: it was addressed; it stays as [x]'} onClick={resolve} />
                        <IconButton icon="terminal" title={s ? 'Show its Claude session next to the diff' : 'Start a Claude of its own for this comment (its own Tab), shown next to the diff'} onClick={claudeFor} />
                        <button type="button" className="icon-action" title="More" aria-label="More" onClick={(e) => showMenu(e, items)}>{ICONS.more}</button>
                      </span>
                    </div>
                    {s && (
                      <button type="button" className={`rv-claude ${state ?? 'idle'}`} title="Show its Claude session next to the diff" onClick={claudeFor}>
                        {STATE_LABEL[state ?? 'idle']}
                      </button>
                    )}
                    {mine ? (
                      <>
                        <textarea
                          autoFocus
                          rows={Math.min(14, Math.max(3, editing!.text.split('\n').length + 1))}
                          value={editing!.text}
                          onChange={(e) => setEditing({ ...editing!, text: e.target.value })}
                          onKeyDown={(e) => {
                            if (e.key === 'Escape') setEditing(undefined)
                            else if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) (e.preventDefault(), save(root.path))
                          }}
                        />
                        <div className="rv-comment-buttons">
                          <button type="button" className="primary" disabled={!editing!.text.trim()} onClick={() => save(root.path)}>Save</button>
                          <button type="button" onClick={() => setEditing(undefined)}>Cancel</button>
                        </div>
                      </>
                    ) : (
                      <div className="rv-comment-text">{c.text}</div>
                    )}
                    {thread && <Thread deskId={deskId} root={root.path} thread={thread} same={c.text} run={remote} />}
                  </li>
                )
              })}
              {th?.alone.map((t) => (
                <li key={t.id} className={'rv-comment' + (t.resolved ? ' resolved' : '')}>
                  <div className="rv-comment-top">
                    <span className="rv-sync" title="Only on the pull request">{ICONS.synced}</span>
                    <button
                      type="button"
                      className="rv-comment-where"
                      title={`${t.path}${t.line ? `:${t.line}` : ''}: show it in the diff`}
                      onClick={() => t.line && onDiff({ path: `${root.path}/${t.path}`, rootPath: root.path, mode: 'review', baseLabel: states[root.path]?.base, line: t.line })}
                    >
                      {t.path.slice(t.path.lastIndexOf('/') + 1)}
                      {t.line && <span className="rv-comment-line">:{t.line}</span>}
                      <span className="rv-comment-dir">{t.path.slice(0, Math.max(0, t.path.lastIndexOf('/')))}</span>
                    </button>
                    {t.outdated && <span className="chip small">outdated</span>}
                  </div>
                  <Thread deskId={deskId} root={root.path} thread={t} run={remote} />
                </li>
              ))}
            </ul>
          </section>
        )
      })}
      {menu && <ContextMenu x={menu.x} y={menu.y} items={menu.items} onClose={() => setMenu(undefined)} />}
    </div>
  )
}
