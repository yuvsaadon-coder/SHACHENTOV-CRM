import { useMemo, useState } from 'react'
import { useToast } from '../context/ToastContext'
import { useAllBranches } from '../hooks/useBranch'
import { useLeadActions, useLeads, type SiteStats } from '../hooks/useLeads'
import { LeadList } from '../components/leads/LeadList'
import { CHANNELS, buildTrackedLink } from '../lib/trackedLinks'
import { PERIODS, computeStats, type PeriodKey } from '../lib/leadStats'

type Tab = 'dash' | 'list' | 'ai' | 'links'
const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)}%` : '—')

function Bar({ value, max, label, sub }: { value: number; max: number; label: string; sub?: string }) {
  return (
    <div className="flex items-center gap-2 text-sm">
      <div className="w-40 shrink-0 truncate text-gray-800" title={label}>{label}</div>
      <div className="h-3 flex-1 rounded bg-gray-100"><div className="h-3 rounded bg-[#141348]" style={{ width: `${max ? Math.max(3, (value / max) * 100) : 0}%` }} /></div>
      <div className="w-20 shrink-0 text-left text-xs tabular-nums text-gray-600">{value}{sub ? ` · ${sub}` : ''}</div>
    </div>
  )
}

export function VolunteerLeadsPage() {
  const { leads, loading, error } = useLeads()
  const { branches } = useAllBranches()
  const { insights, syncNow, siteStats, busy } = useLeadActions()
  const [site, setSite] = useState<SiteStats | null>(null)
  const [siteErr, setSiteErr] = useState('')
  const { toast } = useToast()
  const [tab, setTab] = useState<Tab>('dash')
  const [period, setPeriod] = useState<PeriodKey>('90')
  const [aiText, setAiText] = useState('')
  const [aiNote, setAiNote] = useState('')
  const names = useMemo(() => new Map(branches.map((b) => [b.id, b.name])), [branches])
  const days = PERIODS.find((p) => p.key === period)!.days
  const s = useMemo(() => computeStats(leads, days), [leads, days])

  const runAi = async () => {
    setAiText(''); setAiNote('')
    const r = await insights(days)
    if (!r.ok) { toast(r.error ?? 'הניתוח נכשל', 'error'); return }
    setAiText(r.text ?? ''); setAiNote(r.truncated ? 'התשובה נקטעה — נסה שוב או בחר תקופה קצרה יותר.' : '')
  }
  const loadSite = async () => {
    setSiteErr('')
    const r = await siteStats(days)
    if (!r.ok || !r.data) { setSite(null); setSiteErr(r.error ?? 'הטעינה נכשלה'); return }
    setSite(r.data)
  }
  const pull = async (d?: number) => {
    const r = await syncNow(d)
    if (!r.ok) { toast(r.error ?? 'המשיכה נכשלה', 'error'); return }
    const bad = r.results.filter((x) => !x.ok)
    toast(bad.length ? `חלק מהגיליונות נכשלו: ${bad.map((x) => `${x.source} (${x.error})`).join('; ')}` : `נמשכו ${r.results.reduce((a, x) => a + x.added, 0)} פניות חדשות`, bad.length ? 'error' : 'success')
  }

  const tabs: { k: Tab; label: string }[] = [{ k: 'dash', label: 'דשבורד' }, { k: 'list', label: 'פניות' }, { k: 'ai', label: 'תובנות AI' }, { k: 'links', label: 'קישורי מעקב' }]
  const maxSrc = Math.max(1, ...s.bySource.map((x) => x.total))
  const funnel = [['פניות במעקב', s.trackable], ['נוצר קשר', s.funnel.contacted], ['שובצו', s.funnel.scheduled], ['הגיעו', s.funnel.arrived]] as const

  return (
    <div className="space-y-4" dir="rtl">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-[#141348]">פניות מתנדבים</h1>
          <p className="mt-0.5 text-sm text-gray-500">נמשך מגיליונות התגובות של טפסי ההצטרפות, בימי ראשון ורביעי בבוקר. הסימון מתעדכן גם בגיליון עצמו.</p>
        </div>
        <button type="button" disabled={busy} onClick={() => void pull()} className="min-h-[44px] rounded-lg border border-gray-300 bg-white px-4 text-sm font-medium disabled:opacity-50">🔄 משוך עכשיו</button>
      </div>
      {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800">{error}</p>}

      <div className="flex flex-wrap items-center gap-2">
        <div className="flex gap-1 rounded-full bg-gray-100 p-1" role="tablist">
          {tabs.map((t) => <button key={t.k} type="button" role="tab" aria-selected={tab === t.k} onClick={() => setTab(t.k)} className={`min-h-[44px] rounded-full px-4 text-sm ${tab === t.k ? 'bg-white font-semibold shadow-sm' : 'text-gray-600'}`}>{t.label}</button>)}
        </div>
        {tab !== 'list' && tab !== 'links' && (
          <label className="flex items-center gap-2 text-sm text-gray-600">תקופה
            <select value={period} onChange={(e) => setPeriod(e.target.value as PeriodKey)} className="min-h-[44px] rounded-lg border border-gray-300 px-2">
              {PERIODS.map((p) => <option key={p.key} value={p.key}>{p.label}</option>)}
            </select>
          </label>
        )}
      </div>

      {tab === 'links' ? <TrackedLinks /> : loading ? <p className="text-gray-500">טוען…</p> : leads.length === 0 ? (
        <div className="rounded-xl bg-amber-50 p-6 text-amber-900">
          <p className="font-semibold">עדיין אין פניות במערכת.</p>
          <p className="mt-1 text-sm">לחץ "משוך עכשיו". אם זה נכשל, ההודעה תגיד מה חסר (הרשאה לגיליון, או הפעלת Google Sheets API).</p>
        </div>
      ) : tab === 'list' ? <LeadList leads={leads} branchNames={names} showBranch /> : tab === 'ai' ? (
        <div className="space-y-3">
          <p className="text-sm text-gray-600">הניתוח מתבסס על מספרים מצטברים בלבד. שמות וטלפונים לא נשלחים למודל.</p>
          <button type="button" disabled={busy} onClick={() => void runAi()} className="min-h-[44px] rounded-lg bg-[#141348] px-4 text-sm font-medium text-white disabled:opacity-50">{busy ? 'מנתח…' : '✨ נתח את התקופה'}</button>
          {aiText && <article className="whitespace-pre-wrap rounded-xl border border-gray-200 bg-white p-4 leading-relaxed">{aiText}</article>}
          {aiNote && <p className="text-sm text-amber-800">{aiNote}</p>}
        </div>
      ) : (
        <div className="space-y-5">
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {[
              ['סך פניות', String(s.total)], ['טופלו', `${s.handled} (${pct(s.handled, s.trackable)})`],
              ['תקועות מעל שבוע', String(s.stuck)], ['ימים עד טיפול ראשון', s.avgDaysToFirstContact == null ? '—' : String(s.avgDaysToFirstContact)],
            ].map(([k, v], i) => <div key={k} className="rounded-xl bg-white p-3 shadow-sm"><div className={`text-2xl font-bold ${i === 2 && s.stuck ? 'text-red-700' : ''}`}>{v}</div><div className="text-xs text-gray-500">{k}</div></div>)}
          </div>

          <section className="rounded-xl bg-white p-4 shadow-sm"><h2 className="mb-3 font-semibold">מסלול הפנייה</h2>
            <div className="space-y-2">{funnel.map(([k, v]) => <Bar key={k} label={k} value={v} max={s.trackable} sub={pct(v, s.trackable)} />)}</div>
            {s.total > s.trackable && <p className="mt-2 text-xs text-gray-500">{s.total - s.trackable} פניות היסטוריות נספרות במקורות ובסניפים, ולא במסלול.</p>}
            <p className="mt-2 text-xs text-gray-500">לא ענו: {s.funnel.noAnswer} · לא רלוונטי: {s.funnel.irrelevant}</p>
          </section>

          <section className="rounded-xl bg-white p-4 shadow-sm"><h2 className="mb-1 font-semibold">מאיפה הגיעו</h2>
            <p className="mb-3 text-xs text-gray-500">המספר הכולל, ואחריו כמה מהם הגיעו בפועל. ייתכן שערוץ קטן מביא את מי שבאמת מגיע.</p>
            <div className="space-y-2">{s.bySource.map((x) => <Bar key={x.source} label={x.source} value={x.total} max={maxSrc} sub={`${x.arrived} הגיעו`} />)}</div>
          </section>

          <section className="rounded-xl bg-white p-4 shadow-sm"><h2 className="mb-3 font-semibold">לפי סניף</h2>
            <div className="overflow-x-auto"><table className="w-full min-w-[420px] text-sm">
              <thead><tr className="text-right text-xs text-gray-500"><th className="py-1">סניף</th><th>פניות</th><th>טופלו</th><th>תקועות</th><th>הגיעו</th></tr></thead>
              <tbody>{s.byBranch.map((b) => <tr key={b.branchId} className="border-t border-gray-100"><td className="py-2">{names.get(b.branchId) ?? b.branchId}</td><td>{b.total}</td><td>{b.trackable ? `${b.handled} (${pct(b.handled, b.trackable)})` : '—'}</td><td className={b.stuck ? 'font-semibold text-red-700' : ''}>{b.stuck}</td><td>{b.arrived}</td></tr>)}</tbody>
            </table></div>
          </section>

          <section className="rounded-xl bg-white p-4 shadow-sm"><h2 className="mb-1 font-semibold">תנועה באתר (Google Analytics)</h2>
            <p className="mb-3 text-xs text-gray-500">מאיפה מגיעים לאתר, לדף התרומות, ולחיצות החוצה (JGive וטפסי הרשמה). הנתונים מתחילים להופיע כ-48 שעות אחרי חיבור האתר.</p>
            <button type="button" disabled={busy} onClick={() => void loadSite()} className="min-h-[44px] rounded-lg border border-gray-300 bg-white px-4 text-sm font-medium disabled:opacity-50">{site ? 'רענן' : 'טען נתוני אתר'}</button>
            {siteErr && <p role="alert" className="mt-2 rounded-lg bg-amber-50 p-2 text-sm text-amber-900">{siteErr}</p>}
            {site && (
              <div className="mt-3 space-y-4 text-sm">
                {site.sources.length === 0 ? <p className="text-gray-500">עדיין אין נתונים לתקופה הזו.</p> : <>
                  <div><h3 className="mb-1 font-medium">מקורות כניסה (כניסות)</h3>
                    <div className="space-y-2">{site.sources.map((x) => <Bar key={x.source} label={x.source} value={x.sessions} max={Math.max(...site.sources.map((y) => y.sessions))} />)}</div></div>
                  <div><h3 className="mb-1 font-medium">צפיות בדף התרומות, לפי מקור</h3>
                    {site.donationPage.length === 0 ? <p className="text-gray-500">אין צפיות בדף התרומות בתקופה.</p> : <div className="space-y-2">{site.donationPage.map((x) => <Bar key={x.source} label={x.source} value={x.views} max={Math.max(...site.donationPage.map((y) => y.views))} />)}</div>}</div>
                  <div><h3 className="mb-1 font-medium">לחיצות על קישורים החוצה</h3>
                    {site.outbound.length === 0 ? <p className="text-gray-500">אין לחיצות בתקופה.</p> : <ul className="space-y-1">{site.outbound.map((x, i) => <li key={i} className="flex justify-between gap-2"><span className="truncate" dir="ltr">{x.domain}</span><span className="shrink-0 text-gray-600">{x.source} · {x.clicks}</span></li>)}</ul>}</div>
                </>}
              </div>
            )}
          </section>

          <section className="rounded-xl bg-white p-4 shadow-sm"><h2 className="mb-1 font-semibold">האם המשיכו להגיע אחרי חודש?</h2>
            <p className="text-sm text-gray-700">מתוך {s.month.due} שהגיעו לפני 30 יום ומעלה: <b>{s.month.continued}</b> המשיכו, <b>{s.month.stopped}</b> הפסיקו, <b className={s.month.unchecked ? 'text-indigo-700' : ''}>{s.month.unchecked}</b> עדיין לא נבדקו על ידי הרכז.</p>
          </section>
        </div>
      )}
    </div>
  )
}

function TrackedLinks() {
  const [url, setUrl] = useState('')
  const [channel, setChannel] = useState<string>(CHANNELS[0].key)
  const [campaign, setCampaign] = useState('')
  const [entry, setEntry] = useState('')
  const [copied, setCopied] = useState(false)
  const link = buildTrackedLink({ url, channel, campaign, formEntryId: entry })
  const copy = async () => {
    try { await navigator.clipboard.writeText(link); setCopied(true); setTimeout(() => setCopied(false), 1500) } catch { /* the text below can be selected by hand */ }
  }
  const field = 'min-h-[44px] w-full rounded-lg border border-gray-300 px-3'
  return (
    <div className="max-w-2xl space-y-4">
      <p className="text-sm text-gray-700">כך יודעים בדיוק מאיפה הגיע כל מתנדב ותורם, בלי להסתמך על זיכרון. מכינים קישור נפרד לכל ערוץ, ומפרסמים אותו שם. באתר הנתונים מופיעים ב-Google Analytics (תחת "מקור/אמצעי"), ובטופס ההתנדבות הערוץ נכנס לגיליון ומופיע כאן בדשבורד עם הסימן 🔗.</p>
      <label className="block"><span className="mb-1 block text-sm font-medium">כתובת היעד (טופס ההתנדבות או דף התרומה)</span>
        <input value={url} onChange={(e) => setUrl(e.target.value)} dir="ltr" placeholder="https://..." className={field} /></label>
      <label className="block"><span className="mb-1 block text-sm font-medium">ערוץ הפרסום</span>
        <select value={channel} onChange={(e) => setChannel(e.target.value)} className={field}>{CHANNELS.map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}</select></label>
      <label className="block"><span className="mb-1 block text-sm font-medium">שם קמפיין (לא חובה)</span>
        <input value={campaign} onChange={(e) => setCampaign(e.target.value)} placeholder="למשל: גיוס חורף" className={field} /></label>
      <label className="block"><span className="mb-1 block text-sm font-medium">רק לטופס Google: מספר השאלה "מקור" (לא חובה)</span>
        <input value={entry} onChange={(e) => setEntry(e.target.value)} dir="ltr" inputMode="numeric" placeholder="123456789" className={field} />
        <span className="mt-1 block text-xs text-gray-500">בטופס: מוסיפים שאלת טקסט קצר בשם "מקור". ואז ⋮ ← "קבל קישור למילוי מראש", ממלאים ערך כלשהו, ומעתיקים מהקישור את המספר שאחרי entry.</span></label>
      {link ? (
        <div className="rounded-xl border border-gray-200 bg-white p-3">
          <div className="mb-2 break-all text-sm" dir="ltr">{link}</div>
          <button type="button" onClick={() => void copy()} className="min-h-[44px] rounded-lg bg-[#141348] px-4 text-sm font-medium text-white">{copied ? 'הועתק ✓' : 'העתק קישור'}</button>
        </div>
      ) : <p className="text-sm text-gray-500">הדבק כתובת כדי לקבל קישור.</p>}
    </div>
  )
}
