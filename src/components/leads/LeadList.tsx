import { useMemo, useState } from 'react'
import { useToast } from '../../context/ToastContext'
import { useLeadActions, type Lead } from '../../hooks/useLeads'
import { LEAD_STATUSES, MONTH_CHECK_LABEL, isHandled } from '../../lib/leadStatus'
import { isStuck, monthCheckDue } from '../../lib/leadStats'

const fmtDate = (ms: number) => new Date(ms).toLocaleDateString('he-IL', { timeZone: 'Asia/Jerusalem' })
const waLink = (phone: string) => `https://wa.me/972${phone.replace(/^0/, '')}`
type Filter = 'all' | 'open' | 'stuck' | 'month' | 'done'

function LeadRow({ lead, branchName, showBranch }: { lead: Lead; branchName: string; showBranch: boolean }) {
  const { update, busy } = useLeadActions()
  const { toast } = useToast()
  const [open, setOpen] = useState(false)
  const [note, setNote] = useState(lead.note ?? '')
  const now = Date.now()
  const stuck = isStuck(lead, now), due = monthCheckDue(lead, now)

  const save = async (fields: Parameters<typeof update>[1], okMsg: string) => {
    const r = await update(lead.id, fields)
    if (!r.ok) toast(r.error ?? 'השמירה נכשלה', 'error')
    else toast(r.sheet === 'written' ? okMsg : `${okMsg} (הגיליון יתעדכן בסנכרון הקרוב)`, 'success')
  }

  return (
    <li className={`rounded-xl border bg-white p-3 ${stuck ? 'border-red-300' : 'border-gray-200'}`}>
      <button type="button" onClick={() => setOpen((o) => !o)} className="flex w-full min-h-[44px] items-start justify-between gap-2 text-right" aria-expanded={open}>
        <div className="min-w-0">
          <div className="font-semibold text-gray-900">{lead.name || 'ללא שם'}</div>
          <div className="text-xs text-gray-500">{fmtDate(lead.submittedAtMs)}{showBranch ? ` · ${branchName}` : ''}{lead.heardBucket ? ` · ${lead.heardBucket}` : ''}</div>
        </div>
        <div className="flex shrink-0 flex-col items-end gap-1">
          {lead.historical && !isHandled(lead.status)
            ? <span className="rounded-full bg-gray-100 px-2 py-0.5 text-xs font-medium text-gray-600">היסטורי</span>
            : <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${isHandled(lead.status) ? 'bg-green-100 text-green-800' : 'bg-amber-100 text-amber-800'}`}>{lead.status}</span>}
          {stuck && <span className="text-xs font-medium text-red-700">⚠ תקועה מעל שבוע</span>}
          {due && <span className="text-xs font-medium text-indigo-700">📅 לבדוק אחרי חודש</span>}
        </div>
      </button>

      {open && (
        <div className="mt-3 space-y-3 border-t border-gray-100 pt-3 text-sm">
          <div className="flex flex-wrap gap-2">
            {lead.phone && <a href={`tel:${lead.phone}`} className="inline-flex min-h-[44px] items-center rounded-lg bg-gray-100 px-3 font-medium text-gray-800" dir="ltr">📞 {lead.phone}</a>}
            {lead.phone && <a href={waLink(lead.phone)} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-[44px] items-center rounded-lg bg-green-100 px-3 font-medium text-green-800">וואטסאפ</a>}
          </div>
          <dl className="grid grid-cols-1 gap-1 text-gray-700 sm:grid-cols-2">
            {lead.interests && <div><dt className="inline font-medium">מתעניין/ת ב: </dt><dd className="inline">{lead.interests}</dd></div>}
            {lead.hasCar && <div><dt className="inline font-medium">רכב: </dt><dd className="inline">{lead.hasCar}</dd></div>}
            {lead.heard && <div><dt className="inline font-medium">איך הגיע/ה: </dt><dd className="inline">{lead.heard}</dd></div>}
            {lead.email && <div><dt className="inline font-medium">אימייל: </dt><dd className="inline" dir="ltr">{lead.email}</dd></div>}
            {lead.sheetNote && <div className="sm:col-span-2"><dt className="inline font-medium">מהגיליון: </dt><dd className="inline">{lead.sheetNote}</dd></div>}
          </dl>

          <div>
            <div className="mb-1 text-xs font-medium text-gray-500">סטטוס</div>
            <div className="flex flex-wrap gap-2">
              {LEAD_STATUSES.filter((s) => s !== 'חדש').map((s) => (
                <button key={s} type="button" disabled={busy} onClick={() => void save({ status: s, note }, `הסטטוס עודכן: ${s}`)}
                  className={`min-h-[44px] rounded-lg border px-3 text-sm ${lead.status === s ? 'border-indigo-600 bg-indigo-600 text-white' : 'border-gray-300 bg-white text-gray-800'}`}>{lead.status === s ? '✓ ' : ''}{s}</button>
              ))}
            </div>
          </div>

          <label className="block">
            <span className="mb-1 block text-xs font-medium text-gray-500">הערה</span>
            <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={2} maxLength={1000} className="w-full rounded-lg border border-gray-300 p-2" />
          </label>
          <button type="button" disabled={busy || note === (lead.note ?? '')} onClick={() => void save({ note }, 'ההערה נשמרה')} className="min-h-[44px] rounded-lg bg-[#141348] px-4 text-sm font-medium text-white disabled:opacity-40">שמור הערה</button>

          {(lead.status === 'הגיע' || lead.arrivedAtMs) && (
            <div className="rounded-lg bg-indigo-50 p-3">
              <div className="mb-2 text-sm font-medium text-indigo-900">האם המשיך/ה להגיע אחרי חודש? {lead.monthCheck && <span>({MONTH_CHECK_LABEL[lead.monthCheck]})</span>}</div>
              <div className="flex flex-wrap gap-2">
                <button type="button" disabled={busy} onClick={() => void save({ monthCheck: 'continued' }, 'נשמר: המשיך להגיע')} className="min-h-[44px] rounded-lg border border-green-600 bg-white px-3 text-sm text-green-800">✓ המשיך להגיע</button>
                <button type="button" disabled={busy} onClick={() => void save({ monthCheck: 'stopped' }, 'נשמר: הפסיק להגיע')} className="min-h-[44px] rounded-lg border border-gray-400 bg-white px-3 text-sm text-gray-800">הפסיק להגיע</button>
              </div>
            </div>
          )}

          {lead.statusHistory && lead.statusHistory.length > 0 && (
            <details className="text-xs text-gray-500">
              <summary className="cursor-pointer">היסטוריה ({lead.statusHistory.length})</summary>
              <ul className="mt-1 space-y-0.5">{[...lead.statusHistory].reverse().map((h, i) => <li key={i}>{fmtDate(h.atMs)} · {h.status}{h.by ? ` · ${h.by}` : ''}</li>)}</ul>
            </details>
          )}
        </div>
      )}
    </li>
  )
}

export function LeadList({ leads, branchNames, showBranch }: { leads: Lead[]; branchNames: Map<string, string>; showBranch: boolean }) {
  const [filter, setFilter] = useState<Filter>('open')
  const [q, setQ] = useState('')
  const now = Date.now()
  const counts = useMemo(() => ({
    all: leads.length,
    open: leads.filter((l) => !l.historical && !isHandled(l.status)).length,
    stuck: leads.filter((l) => isStuck(l, now)).length,
    month: leads.filter((l) => monthCheckDue(l, now)).length,
    done: leads.filter((l) => !l.historical && isHandled(l.status)).length,
  }), [leads, now])
  const shown = leads.filter((l) => {
    if (filter === 'open' && (l.historical || isHandled(l.status))) return false
    if (filter === 'done' && (l.historical || !isHandled(l.status))) return false
    if (filter === 'stuck' && !isStuck(l, now)) return false
    if (filter === 'month' && !monthCheckDue(l, now)) return false
    const t = q.trim()
    return !t || l.name.includes(t) || l.phone.includes(t.replace(/\D/g, '') || '§')
  })
  const tabs: { k: Filter; label: string }[] = [
    { k: 'open', label: 'לא טופלו' }, { k: 'stuck', label: 'תקועות' }, { k: 'month', label: 'בדיקת חודש' }, { k: 'done', label: 'טופלו' }, { k: 'all', label: 'הכול' },
  ]
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2" role="tablist">
        {tabs.map((t) => (
          <button key={t.k} type="button" role="tab" aria-selected={filter === t.k} onClick={() => setFilter(t.k)}
            className={`min-h-[44px] rounded-full border px-4 text-sm ${filter === t.k ? 'border-[#141348] bg-[#141348] text-white' : 'border-gray-300 bg-white text-gray-800'}`}>{t.label} ({counts[t.k]})</button>
        ))}
      </div>
      <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="חיפוש לפי שם או טלפון" className="min-h-[44px] w-full rounded-lg border border-gray-300 px-3" />
      {shown.length === 0 ? <p className="rounded-xl bg-gray-50 p-6 text-center text-gray-500">אין פניות להצגה.</p> : (
        <ul className="space-y-2">{shown.slice(0, 200).map((l) => <LeadRow key={l.id} lead={l} showBranch={showBranch} branchName={branchNames.get(l.branchId) ?? l.branchId} />)}</ul>
      )}
      {shown.length > 200 && <p className="text-center text-xs text-gray-500">מוצגות 200 הראשונות. השתמש בחיפוש כדי לצמצם.</p>}
    </div>
  )
}
