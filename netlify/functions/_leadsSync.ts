/**
 * Pulls volunteer sign-ups from the branches' Google Form response sheets into Firestore
 * (volunteer_leads) and writes our follow-up back into clearly named [CRM] columns of the same sheet.
 * Sources live in lead_sources/{id}: { spreadsheetId, gid?, branchId, label, enabled }.
 * Existing sheet columns are never modified. A lead's follow-up is never overwritten by a re-sync.
 */
import { FieldValue, type Firestore } from 'firebase-admin/firestore'
import { CRM_COLUMNS, areaFromSheetName, branchForArea, colLetter, mapColumns, normPhone, parseRows, toMs, type ColumnMap, type ParsedLead } from './_leadsCore'
import { listSharedSpreadsheets, readRows, sheetTitle, writeCells, type CellWrite } from './_leadsSheets'

export const DEFAULT_STATUS = 'הועבר לרכז'
export const DEFAULT_NOTE = 'הועבר להמשך טיפול רכזים'
const DAY = 86400_000

export interface SourceDoc { spreadsheetId: string; gid?: number; branchId: string; label: string; enabled?: boolean; lastSyncAtMs?: number; sheetTitle?: string }
export interface SyncResult { source: string; ok: boolean; added: number; updated: number; written: number; error?: string }

interface LeadDoc { sourceId: string; row: number; submittedAtMs: number; phone: string; status?: string; handled?: boolean; note?: string; updatedAtMs?: number; monthCheck?: string | null; sheetWrittenAtMs?: number }

const yesNo = (b: boolean) => (b ? 'כן' : 'לא')
const fmt = (ms?: number) => (ms ? new Date(ms).toLocaleString('he-IL', { timeZone: 'Asia/Jerusalem' }) : '')

/** The row of the lead in the sheet right now (rows can move if someone sorts or deletes). */
function locateRow(rows: unknown[][], cols: ColumnMap, l: LeadDoc): number | null {
  const ok = (i: number) => {
    const r = rows[i]
    return !!r && toMs(r[cols.timestamp]) === l.submittedAtMs && (cols.phone < 0 || normPhone(r[cols.phone]) === l.phone)
  }
  if (l.row - 1 < rows.length && ok(l.row - 1)) return l.row
  for (let i = 1; i < rows.length; i++) if (ok(i)) return i + 1
  return null
}

export async function syncSource(db: Firestore, id: string, src: SourceDoc, sinceMs: number, historical = false): Promise<SyncResult> {
  const out: SyncResult = { source: src.label || id, ok: false, added: 0, updated: 0, written: 0 }
  try {
    const title = src.sheetTitle || (await sheetTitle(src.spreadsheetId, src.gid))
    let rows = await readRows(src.spreadsheetId, title)
    if (rows.length === 0) throw new Error('הגיליון ריק')

    // our columns: create the headers (to the right of everything else) when they do not exist yet
    let cols = mapColumns((rows[0] ?? []).map((h) => String(h ?? '')))
    const missing = CRM_COLUMNS.filter((_, i) => Object.values(cols.crm)[i] < 0)
    let canWrite = true
    if (missing.length > 0) {
      // keep the five columns together, in order, starting at the first free column
      const first = Math.max((rows[0] ?? []).length, 0)
      try {
        await writeCells(src.spreadsheetId, title, [{ range: `${colLetter(first)}1:${colLetter(first + CRM_COLUMNS.length - 1)}1`, values: [CRM_COLUMNS.slice() as unknown[]] }])
        rows = await readRows(src.spreadsheetId, title)
        cols = mapColumns((rows[0] ?? []).map((h) => String(h ?? '')))
      } catch {
        // a sheet shared as "viewer": still read it (the dashboard works), just do not write the follow-up back
        canWrite = false
      }
    }

    const { leads } = parseRows(id, rows, sinceMs)
    const existing = new Map<string, LeadDoc>()
    const refs = leads.map((l) => db.collection('volunteer_leads').doc(l.id))
    for (let i = 0; i < refs.length; i += 200) {
      const snaps = await db.getAll(...refs.slice(i, i + 200))
      snaps.forEach((s) => { if (s.exists) existing.set(s.id, s.data() as LeadDoc) })
    }

    let batch = db.batch(), n = 0
    const flush = async () => { if (n > 0) { await batch.commit(); batch = db.batch(); n = 0 } }
    for (const l of leads) {
      const ref = db.collection('volunteer_leads').doc(l.id)
      const prev = existing.get(l.id)
      const base = { sourceId: id, branchId: src.branchId, sourceLabel: src.label, row: l.row, submittedAtMs: l.submittedAtMs, submittedAt: new Date(l.submittedAtMs) }
      if (!prev) {
        batch.set(ref, {
          ...base, name: l.name, phone: l.phone, email: l.email, interests: l.interests, hasCar: l.hasCar, heard: l.heard, heardBucket: l.heardBucket, trackedSource: l.trackedSource,
          sheetNote: l.sheetNote, status: DEFAULT_STATUS, handled: false, note: historical ? '' : DEFAULT_NOTE, statusHistory: historical ? [] : [{ status: DEFAULT_STATUS, atMs: Date.now(), by: 'מערכת' }],
          // history is for analysis only: not tracked, never flagged as stuck, never written back to the sheet
          historical, arrivedAtMs: null, monthCheck: null, createdAtMs: Date.now(), updatedAtMs: historical ? 0 : Date.now(), sheetWrittenAtMs: 0,
        })
        out.added++
      } else {
        batch.update(ref, { ...base, sheetNote: l.sheetNote, trackedSource: l.trackedSource })
        out.updated++
      }
      if (++n >= 400) await flush()
    }
    await flush()

    // write follow-up back: new leads and any lead changed in the CRM since it was last written
    const pending = canWrite ? await db.collection('volunteer_leads').where('sourceId', '==', id).get() : { docs: [] as FirebaseFirestore.QueryDocumentSnapshot[] }
    const writes: CellWrite[] = []
    const marks: { id: string }[] = []
    for (const d of pending.docs) {
      const l = d.data() as LeadDoc
      if ((l.sheetWrittenAtMs ?? 0) >= (l.updatedAtMs ?? 0)) continue
      const row = locateRow(rows, cols, l)
      if (!row) continue
      const c = mapColumns((rows[0] ?? []).map((h) => String(h ?? ''))).crm
      const first = Math.min(c.status, c.handled, c.note, c.updated, c.monthCheck)
      writes.push({
        range: `${colLetter(first)}${row}:${colLetter(first + CRM_COLUMNS.length - 1)}${row}`,
        values: [[l.status ?? '', yesNo(!!l.handled), l.note ?? '', fmt(l.updatedAtMs), l.monthCheck === 'continued' ? 'המשיך להגיע' : l.monthCheck === 'stopped' ? 'הפסיק להגיע' : '']],
      })
      marks.push({ id: d.id })
    }
    await writeCells(src.spreadsheetId, title, writes)
    for (let i = 0; i < marks.length; i += 400) {
      const b = db.batch()
      for (const m of marks.slice(i, i + 400)) b.update(db.collection('volunteer_leads').doc(m.id), { sheetWrittenAtMs: Date.now() })
      await b.commit()
    }
    out.written = writes.length
    await db.collection('lead_sources').doc(id).set({ lastSyncAtMs: Date.now(), lastSyncOk: true, lastError: canWrite ? null : 'הגיליון משותף לקריאה בלבד — המעקב לא נכתב בחזרה אליו', readOnly: !canWrite, sheetTitle: title }, { merge: true })
    out.ok = true
  } catch (e) {
    out.error = e instanceof Error ? e.message : String(e)
    await db.collection('lead_sources').doc(id).set({ lastSyncAtMs: Date.now(), lastSyncOk: false, lastError: out.error }, { merge: true }).catch(() => null)
  }
  return out
}

/** First run for a source reads the last two weeks; later runs read since the last sync (with a few days of overlap). */
/** Registers every "טופס הצטרפות סניף X (Responses)" sheet shared with the server that is not registered yet. */
export async function discoverSources(db: Firestore): Promise<{ added: string[]; unmatched: string[]; error?: string }> {
  const out = { added: [] as string[], unmatched: [] as string[], error: undefined as string | undefined }
  try {
    const sheets = (await listSharedSpreadsheets()).filter((f) => areaFromSheetName(f.name))
    const known = new Set((await db.collection('lead_sources').get()).docs.map((d) => (d.data() as SourceDoc).spreadsheetId))
    const branches = (await db.collection('branches').get()).docs.map((d) => ({ id: d.id, name: String((d.data() as { name?: string }).name ?? '') }))
    for (const f of sheets) {
      if (known.has(f.id)) continue
      const area = areaFromSheetName(f.name)!
      const b = branchForArea(area, branches)
      // never guess when unclear: register it switched off with the candidates, so nobody's inquiries land in the wrong branch
      await db.collection('lead_sources').doc(`auto-${f.id.slice(0, 10)}`).set({ label: f.name.replace(/\s*\((Responses|תגובות)[^)]*\)\s*$/i, ''), spreadsheetId: f.id, branchId: b?.id ?? '', enabled: !!b && !b.ambiguous, needsReview: !b || b.ambiguous, auto: true })
      ;(b && !b.ambiguous ? out.added : out.unmatched).push(f.name)
    }
  } catch (e) { out.error = e instanceof Error ? e.message : String(e) }
  return out
}

export async function runLeadsSync(db: Firestore, opts: { days?: number; historical?: boolean } = {}): Promise<SyncResult[]> {
  const disc = await discoverSources(db)
  if (disc.error) console.error('lead source discovery:', disc.error)
  else if (disc.added.length || disc.unmatched.length) console.log('lead sources found', JSON.stringify(disc))
  const snap = await db.collection('lead_sources').get()
  const results: SyncResult[] = []
  for (const d of snap.docs) {
    const s = d.data() as SourceDoc
    if (s.enabled === false || !s.spreadsheetId || !s.branchId) continue
    const since = opts.days != null ? Date.now() - opts.days * DAY : s.lastSyncAtMs ? s.lastSyncAtMs - 5 * DAY : Date.now() - 14 * DAY
    results.push(await syncSource(db, d.id, s, since, !!opts.historical))
  }
  void FieldValue
  return results
}

export type { ParsedLead }
