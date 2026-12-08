/**
 * Volunteer sign-up forms (Google Forms -> response sheets): turning a sheet into leads.
 * Pure functions, no network, so they can be tested. Each branch has its own sheet and the
 * columns differ between branches, so columns are found by their header text.
 */
import { createHash } from 'node:crypto'

export const CRM_COLUMNS = ['[CRM] סטטוס', '[CRM] טופל', '[CRM] הערה', '[CRM] עודכן', '[CRM] המשיך אחרי חודש'] as const

export interface ColumnMap {
  timestamp: number; /** the pre-filled "source" answer from a tracked link */ source: number; name: number; phone: number; email: number; interests: number; car: number; heard: number
  /** Columns the branch already fills by hand (e.g. "האם דיברתי איתה/ו?") - read-only for us. */
  manual: number[]
  /** [CRM] columns by field. -1 when the sheet does not have them yet. */
  crm: Record<'status' | 'handled' | 'note' | 'updated' | 'monthCheck', number>
}

const norm = (s: unknown) => String(s ?? '').trim().toLowerCase()
const find = (headers: string[], test: (h: string) => boolean, skip: number[] = []) =>
  headers.findIndex((h, i) => !skip.includes(i) && test(norm(h)))

export function mapColumns(headers: string[]): ColumnMap {
  const timestamp = find(headers, (h) => h.includes('חותמת זמן') || h === 'timestamp')
  const phone = find(headers, (h) => h.includes('טלפון') || h.includes('נייד') || h.includes('phone'))
  const name = find(headers, (h) => h.includes('שם'), [phone])
  // the form collects the email twice in some branches ("Email Address" + "כתובת מייל"): keep the first
  const email = find(headers, (h) => h.includes('מייל') || h.includes('אימייל') || h.includes('email'))
  const interests = find(headers, (h) => h.includes('להתנדב') || h.includes('תחום'))
  const car = find(headers, (h) => h.includes('רכב'))
  const heard = find(headers, (h) => h.includes('הגעת') || h.includes('שמעת') || h.includes('איך הכרת'))
  const source = find(headers, (h) => h === 'מקור' || h === 'מקור הגעה (אל תשנה)' || h === 'source' || h.startsWith('מקור (') )
  const crmIdx = (label: string) => headers.findIndex((h) => String(h).trim() === label)
  const crm = { status: crmIdx(CRM_COLUMNS[0]), handled: crmIdx(CRM_COLUMNS[1]), note: crmIdx(CRM_COLUMNS[2]), updated: crmIdx(CRM_COLUMNS[3]), monthCheck: crmIdx(CRM_COLUMNS[4]) }
  const manual = headers
    .map((h, i) => ({ h: norm(h), i }))
    .filter(({ h, i }) => h && !String(headers[i]).startsWith('[CRM]') && (h.includes('שיחה') || h.includes('דיברתי') || h.includes('יגיע') || h.includes('ת/יגיע') || h.includes('תשובת')))
    .map(({ i }) => i)
  return { timestamp, source, name, phone, email, interests, car, heard, manual, crm }
}

/** Google serial date (days since 1899-12-30, UTC) or a "d/m/yyyy hh:mm:ss" string -> ms. */
export function toMs(v: unknown): number | null {
  if (typeof v === 'number' && Number.isFinite(v)) return Math.round((v - 25569) * 86400_000)
  if (typeof v === 'string') {
    const m = /^(\d{1,2})[/.](\d{1,2})[/.](\d{4})(?:\s+(\d{1,2}):(\d{2})(?::(\d{2}))?)?$/.exec(v.trim())
    if (m) return Date.UTC(+m[3], +m[2] - 1, +m[1], +(m[4] ?? 0), +(m[5] ?? 0), +(m[6] ?? 0))
    const t = Date.parse(v)
    return Number.isNaN(t) ? null : t
  }
  return null
}

export const digits = (s: unknown) => String(s ?? '').replace(/\D/g, '')
/** 972501234567 / 050-1234567 / 501234567 -> 0501234567 */
export function normPhone(s: unknown): string {
  let d = digits(s)
  if (d.startsWith('972')) d = '0' + d.slice(3)
  if (d.length === 9 && !d.startsWith('0')) d = '0' + d
  return d
}

/** Where people heard about us, grouped so the analysis is readable. The raw answer is always kept too. */
export function heardBucket(raw: string): string {
  const t = norm(raw)
  if (!t) return 'לא צוין'
  const rules: [string, RegExp][] = [
    ['חבר/ה או מכר', /חבר|מכר|קרוב|משפחה|בן זוג|שכן|המלצ|מפה לאוזן|אחר[יי]ם/],
    ['פייסבוק', /פייסבוק|facebook|פיסבוק/],
    ['אינסטגרם', /אינסטגרם|instagram|אינסטה/],
    ['וואטסאפ / קבוצה', /וואטסאפ|וואצאפ|whatsapp|קבוצה|ווטסאפ/],
    ['גוגל / חיפוש באינטרנט', /גוגל|google|חיפוש|אתר|אינטרנט/],
    ['בית ספר / צבא / שנת שירות / אוניברסיטה', /בית ספר|בי"ס|צבא|שנת שירות|שנ"ש|מכינה|אוניברסיט|סטודנט|מדרשה|תנועת נוער|שנה א/],
    ['שכן טוב: מתנדב או כרטיס ביקור', /כרטיס|פלאייר|פלייר|שלט|מודעה|עלון|חלוקה|אירוע|דוכן/],
    ['תקשורת / כתבה', /כתבה|עיתון|רדיו|טלוויזיה|חדשות|ynet|וואלה|פודקאסט/],
  ]
  for (const [label, re] of rules) if (re.test(t)) return label
  return 'אחר'
}

export interface ParsedLead {
  id: string
  row: number // 1-based sheet row
  submittedAtMs: number
  name: string
  phone: string
  email: string
  interests: string
  hasCar: string
  heard: string
  heardBucket: string
  sheetNote: string
  /** from a tracked link (exact), as opposed to what the person remembered */
  trackedSource: string
}

export function leadId(sourceId: string, submittedAtMs: number, phone: string): string {
  return createHash('sha1').update(`${sourceId}|${submittedAtMs}|${phone}`).digest('hex').slice(0, 24)
}

export function parseRows(sourceId: string, rows: unknown[][], sinceMs: number): { leads: ParsedLead[]; cols: ColumnMap } {
  const headers = (rows[0] ?? []).map((h) => String(h ?? ''))
  const cols = mapColumns(headers)
  const leads: ParsedLead[] = []
  if (cols.timestamp < 0) return { leads, cols }
  const cell = (r: unknown[], i: number) => (i >= 0 ? String(r[i] ?? '').trim() : '')
  for (let i = 1; i < rows.length; i++) {
    const r = rows[i] ?? []
    const ms = toMs(r[cols.timestamp])
    if (ms == null || ms < sinceMs) continue
    const phone = normPhone(cell(r, cols.phone))
    const name = cell(r, cols.name)
    if (!phone && !name) continue
    const heard = cell(r, cols.heard)
    leads.push({
      id: leadId(sourceId, ms, phone), row: i + 1, submittedAtMs: ms, name, phone, email: cell(r, cols.email),
      interests: cell(r, cols.interests), hasCar: cell(r, cols.car), heard, heardBucket: heardBucket(heard),
      sheetNote: cols.manual.map((c) => cell(r, c)).filter(Boolean).join(' | '),
      trackedSource: cell(r, cols.source),
    })
  }
  return { leads, cols }
}

/** 0-based column index -> A1 letter(s). */
export function colLetter(i: number): string {
  let s = ''
  for (let n = i + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s
  return s
}

/** "טופס הצטרפות סניף גילה (Responses)" -> "גילה". Null when the sheet is not a branch sign-up form's responses. */
export function areaFromSheetName(name: string): string | null {
  const m = /הצטרפות\s+(?:סניף\s+|ל?סניף\s+)?(.+?)\s*(?:\((?:Responses|תגובות)[^)]*\)|[-–]\s*(?:Responses|תגובות))\s*$/i.exec(name.trim())
  const a = m?.[1]?.trim()
  return a || null
}

/** The branch a form belongs to: the one whose name ends with the area; food-basket branches win over clubs. Null if none or unclear. */
export function branchForArea(area: string, branches: { id: string; name: string }[]): { id: string; ambiguous: boolean } | null {
  const a = area.replace(/\s+/g, ' ').trim()
  const hits = branches.filter((b) => (b.name.split(' - ').pop() ?? b.name).includes(a) || b.name.includes(a))
  if (hits.length === 0) return null
  const food = hits.filter((b) => b.name.startsWith('סלי מזון'))
  if (food.length === 1) return { id: food[0].id, ambiguous: false }
  if (hits.length === 1) return { id: hits[0].id, ambiguous: false }
  return { id: (food[0] ?? hits[0]).id, ambiguous: true }
}
