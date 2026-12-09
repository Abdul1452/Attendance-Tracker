import { useId, useState } from 'react'
import { History, X } from 'lucide-react'
import { STATUSES, statusClass, type AttendanceStatus } from './status'
import './attendance.css'

export type AttendanceEntry = {
  id?: string; studentId: string; studentName: string; initials: string; status: string
  recordedAt: string; updatedAt?: string; source?: string; updatedBy?: string; lastChangeReason?: string | null
}
type AuditEntry = {
  id: number; action: 'Created' | 'StatusChanged'; oldStatus: string | null; newStatus: string
  reason: string | null; source: string; changedAt: string; changedBy: { name: string; role: string }
}

async function request<T>(path: string, token: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, { ...init, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}`, ...init?.headers } })
  if (!res.ok) { const body = await res.json().catch(() => ({})); throw new Error(body.message ?? `Request failed (${res.status})`) }
  return res.status === 204 ? (undefined as T) : res.json()
}

type Props = {
  token: string
  sessionId: string
  studentId: string
  studentName: string
  entry?: AttendanceEntry
  onSaved: () => void | Promise<void>
}

/**
 * Lets a teacher set a student's attendance status. The first mark is saved
 * straight away; changing an existing record asks for a correction reason,
 * which the API stores in the audit trail. The history button shows that trail.
 * Give it a `key` that changes with the session and record version so stale
 * edits are discarded when the data refreshes.
 */
export function AttendanceStatusControl({ token, sessionId, studentId, studentName, entry, onSaved }: Props) {
  const [pending, setPending] = useState<AttendanceStatus | null>(null)
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [history, setHistory] = useState<AuditEntry[] | null>(null)
  const reasonId = useId()
  const base = `/api/sessions/${encodeURIComponent(sessionId)}/attendance/${encodeURIComponent(studentId)}`

  const save = async (status: AttendanceStatus, why?: string) => {
    setBusy(true); setError('')
    try {
      await request(base, token, { method: 'PUT', body: JSON.stringify({ status, ...(why ? { reason: why } : {}), ...(entry?.updatedAt ? { expectedUpdatedAt: entry.updatedAt } : {}) }) })
      setPending(null); setReason(''); setHistory(null)
      await onSaved()
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not save attendance.') }
    finally { setBusy(false) }
  }

  const choose = (value: string) => {
    const status = value as AttendanceStatus
    if (!STATUSES.includes(status) || status === entry?.status) return
    if (!entry) { void save(status); return }
    setPending(status)
  }

  const toggleHistory = async () => {
    if (history) { setHistory(null); return }
    setError('')
    try { setHistory(await request<AuditEntry[]>(`${base}/history`, token)) }
    catch (e) { setError(e instanceof Error ? e.message : 'Could not load history.') }
  }

  return <div className="att-control">
    <span className={`status ${statusClass(entry?.status)}`}><i /></span>
    <select aria-label={`Attendance status for ${studentName}`} value={pending ?? entry?.status ?? ''} disabled={busy} onChange={event => choose(event.target.value)}>
      {!entry && <option value="">Not marked</option>}
      {STATUSES.map(status => <option key={status} value={status}>{status}</option>)}
    </select>
    {entry && <button type="button" className="att-icon" aria-label={`Attendance history for ${studentName}`} aria-expanded={Boolean(history)} onClick={() => void toggleHistory()}><History size={13} /></button>}
    {pending && <form className="att-popover" onSubmit={event => { event.preventDefault(); void save(pending, reason.trim()) }}>
      <div className="att-popover-head"><b>Change {entry?.status} → {pending}</b><button type="button" className="att-icon" aria-label="Cancel change" onClick={() => { setPending(null); setReason(''); setError('') }}><X size={13} /></button></div>
      <label htmlFor={reasonId}>Reason for correction</label>
      <textarea id={reasonId} required minLength={3} maxLength={500} rows={2} value={reason} placeholder="e.g. Doctor's note received" onChange={event => setReason(event.target.value)} autoFocus />
      <button className="primary full" type="submit" disabled={busy || reason.trim().length < 3}>{busy ? 'Saving…' : 'Save correction'}</button>
    </form>}
    {history && <div className="att-popover" role="dialog" aria-label={`Attendance history for ${studentName}`}>
      <div className="att-popover-head"><b>History</b><button type="button" className="att-icon" aria-label="Close history" onClick={() => setHistory(null)}><X size={13} /></button></div>
      <ol className="att-history">{history.map(item => <li key={item.id}>
        <b>{item.action === 'Created' ? `Recorded ${item.newStatus}` : `${item.oldStatus} → ${item.newStatus}`}</b>
        <small>{item.changedBy.name} · {new Date(item.changedAt).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}</small>
        {item.reason && <em>“{item.reason}”</em>}
      </li>)}</ol>
    </div>}
    {error && <p role="alert" className="att-error">{error}</p>}
  </div>
}
