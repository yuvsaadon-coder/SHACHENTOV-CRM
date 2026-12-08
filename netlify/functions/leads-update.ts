/**
 * Updates the follow-up of a volunteer inquiry: status, note, and the one-month check.
 * Coordinators may only touch inquiries of their own branches; HQ staff may touch all.
 *   POST {id, status?, note?, monthCheck?: 'continued'|'stopped'|null}
 */
import type { Handler } from '@netlify/functions'
import { corsHeaders, handleOptions } from './_cors'
import { canAccessBranch } from './_branchAuth'
import { requireCaller } from './_leadsAuth'
import { sheetTitle, readRows, writeCells } from './_leadsSheets'
import { CRM_COLUMNS, colLetter, mapColumns, normPhone, toMs } from './_leadsCore'

const STATUSES = ['חדש', 'הועבר לרכז', 'נוצר קשר', 'לא ענה', 'שובץ', 'הגיע', 'לא רלוונטי']

export const handler: Handler = async (event) => {
  const origin = event.headers['origin']
  const cors = corsHeaders(origin)
  if (event.httpMethod === 'OPTIONS') return handleOptions(origin)
  const reply = (statusCode: number, body: unknown) => ({ statusCode, headers: { ...cors, 'Content-Type': 'application/json; charset=utf-8' }, body: JSON.stringify(body) })
  if (event.httpMethod !== 'POST') return reply(405, { error: 'Method Not Allowed' })

  const auth = await requireCaller(event)
  if (!auth.ok) return reply(auth.status, { error: auth.error })
  const { db } = auth

  let body: { id?: string; status?: string; note?: string; monthCheck?: string | null }
  try { body = JSON.parse(event.body ?? '{}') } catch { return reply(400, { error: 'בקשה לא תקינה' }) }
  if (!body.id) return reply(400, { error: 'חסר מזהה פנייה' })
  if (body.status !== undefined && !STATUSES.includes(body.status)) return reply(400, { error: 'סטטוס לא מוכר' })
  if (body.note !== undefined && String(body.note).length > 1000) return reply(400, { error: 'ההערה ארוכה מדי' })
  if (body.monthCheck !== undefined && body.monthCheck !== null && !['continued', 'stopped'].includes(body.monthCheck)) return reply(400, { error: 'ערך לא תקין' })

  const ref = db.collection('volunteer_leads').doc(body.id)
  const snap = await ref.get()
  if (!snap.exists) return reply(404, { error: 'הפנייה לא נמצאה' })
  const lead = snap.data() as { branchId: string; sourceId: string; status?: string; arrivedAtMs?: number | null; statusHistory?: unknown[]; row: number; submittedAtMs: number; phone: string }

  if (auth.role === 'coordinator' && !(await canAccessBranch(db, auth.uid, lead.branchId))) return reply(403, { error: 'הפנייה אינה שייכת לסניף שלך.' })

  const now = Date.now()
  const upd: Record<string, unknown> = { updatedAtMs: now, updatedBy: auth.name || auth.uid }
  if (body.status !== undefined && body.status !== lead.status) {
    upd.status = body.status
    upd.handled = body.status !== 'חדש' && body.status !== 'הועבר לרכז'
    upd.statusHistory = [...(lead.statusHistory ?? []), { status: body.status, atMs: now, by: auth.name || auth.uid, note: body.note ?? null }].slice(-30)
    if (body.status === 'הגיע' && !lead.arrivedAtMs) upd.arrivedAtMs = now
    if (body.status !== 'הגיע' && body.status !== 'שובץ') { upd.arrivedAtMs = lead.arrivedAtMs ?? null }
  }
  if (body.note !== undefined) upd.note = String(body.note).trim()
  if (body.monthCheck !== undefined) { upd.monthCheck = body.monthCheck; upd.monthCheckAtMs = body.monthCheck ? now : null }
  await ref.update(upd)

  // write back to the sheet right away; if it fails the next scheduled run does it (updatedAtMs > sheetWrittenAtMs)
  let sheet: 'written' | 'later' = 'later'
  try {
    const src = (await db.collection('lead_sources').doc(lead.sourceId).get()).data() as { spreadsheetId: string; sheetTitle?: string; gid?: number } | undefined
    if (src) {
      const title = src.sheetTitle || (await sheetTitle(src.spreadsheetId, src.gid))
      const rows = await readRows(src.spreadsheetId, title)
      const cols = mapColumns((rows[0] ?? []).map((h) => String(h ?? '')))
      const first = Math.min(cols.crm.status, cols.crm.handled, cols.crm.note, cols.crm.updated, cols.crm.monthCheck)
      const fresh = { ...(await ref.get()).data() } as { status?: string; handled?: boolean; note?: string; updatedAtMs?: number; monthCheck?: string | null }
      let row = lead.row
      const matches = (i: number) => rows[i] && toMs(rows[i][cols.timestamp]) === lead.submittedAtMs && (cols.phone < 0 || normPhone(rows[i][cols.phone]) === lead.phone)
      if (!matches(row - 1)) { row = 0; for (let i = 1; i < rows.length; i++) if (matches(i)) { row = i + 1; break } }
      if (first >= 0 && row > 0) {
        await writeCells(src.spreadsheetId, title, [{
          range: `${colLetter(first)}${row}:${colLetter(first + CRM_COLUMNS.length - 1)}${row}`,
          values: [[fresh.status ?? '', fresh.handled ? 'כן' : 'לא', fresh.note ?? '', new Date(fresh.updatedAtMs ?? now).toLocaleString('he-IL', { timeZone: 'Asia/Jerusalem' }), fresh.monthCheck === 'continued' ? 'המשיך להגיע' : fresh.monthCheck === 'stopped' ? 'הפסיק להגיע' : '']],
        }])
        await ref.update({ sheetWrittenAtMs: Date.now() })
        sheet = 'written'
      }
    }
  } catch (e) { console.error('leads-update sheet write failed', e instanceof Error ? e.message : e) }
  return reply(200, { ok: true, sheet })
}
