/** Google Sheets access for the volunteer-form sync, with the server's own service account. */
import { JWT } from 'google-auth-library'

const SCOPE = 'https://www.googleapis.com/auth/spreadsheets'
let client: JWT | null = null

async function token(): Promise<string> {
  if (!client) {
    const raw = process.env.FIREBASE_SERVICE_ACCOUNT
    if (!raw) throw new Error('Missing FIREBASE_SERVICE_ACCOUNT')
    const key = JSON.parse(raw) as { client_email: string; private_key: string }
    client = new JWT({ email: key.client_email, key: key.private_key, scopes: [SCOPE] })
  }
  const t = (await client.getAccessToken()).token
  if (!t) throw new Error('no Google access token')
  return t
}

async function call(url: string, init?: RequestInit): Promise<unknown> {
  const res = await fetch(url, { ...init, headers: { Authorization: `Bearer ${await token()}`, 'Content-Type': 'application/json', ...(init?.headers ?? {}) } })
  const body = (await res.json().catch(() => ({}))) as { error?: { message?: string; status?: string } }
  if (!res.ok) {
    const why = res.status === 403 && /has not been used|disabled/i.test(body.error?.message ?? '') ? 'Google Sheets API לא מופעל בפרויקט'
      : res.status === 403 || res.status === 404 ? 'אין הרשאה לגיליון (לא שותף עם חשבון השרת)' : (body.error?.message ?? `HTTP ${res.status}`)
    throw new Error(why)
  }
  return body
}

const base = (id: string) => `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(id)}`

export async function sheetTitle(id: string, gid?: number): Promise<string> {
  const j = (await call(`${base(id)}?fields=sheets.properties`)) as { sheets: { properties: { title: string; sheetId: number } }[] }
  const s = gid != null ? j.sheets.find((x) => x.properties.sheetId === gid) : j.sheets[0]
  if (!s) throw new Error('הלשונית לא נמצאה')
  return s.properties.title
}

/** Raw values; dates come back as serial numbers so day/month order cannot be misread. */
export async function readRows(id: string, title: string): Promise<unknown[][]> {
  const q = `valueRenderOption=UNFORMATTED_VALUE&dateTimeRenderOption=SERIAL_NUMBER&majorDimension=ROWS`
  const j = (await call(`${base(id)}/values/${encodeURIComponent(`'${title}'`)}?${q}`)) as { values?: unknown[][] }
  return j.values ?? []
}

export interface CellWrite { range: string; values: unknown[][] }

/** Writes ONLY the given ranges (our [CRM] columns); never anything else. */
export async function writeCells(id: string, title: string, writes: CellWrite[]): Promise<void> {
  if (writes.length === 0) return
  for (let i = 0; i < writes.length; i += 400) {
    await call(`${base(id)}/values:batchUpdate`, {
      method: 'POST',
      body: JSON.stringify({ valueInputOption: 'USER_ENTERED', data: writes.slice(i, i + 400).map((w) => ({ range: `'${title}'!${w.range}`, values: w.values })) }),
    })
  }
}

// ── finding the branches' response sheets by themselves ──
let driveClient: JWT | null = null
/** Spreadsheets that were shared with the service account (needs the Google Drive API enabled). */
export async function listSharedSpreadsheets(): Promise<{ id: string; name: string }[]> {
  if (!driveClient) {
    const key = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT ?? '{}') as { client_email: string; private_key: string }
    driveClient = new JWT({ email: key.client_email, key: key.private_key, scopes: ['https://www.googleapis.com/auth/drive.readonly'] })
  }
  const out: { id: string; name: string }[] = []
  let page = ''
  for (let i = 0; i < 10; i++) {
    const t = (await driveClient.getAccessToken()).token
    const q = encodeURIComponent("mimeType='application/vnd.google-apps.spreadsheet' and trashed=false")
    const res = await fetch(`https://www.googleapis.com/drive/v3/files?q=${q}&fields=nextPageToken,files(id,name)&pageSize=200&supportsAllDrives=true&includeItemsFromAllDrives=true${page ? `&pageToken=${page}` : ''}`, { headers: { Authorization: `Bearer ${t}` } })
    const j = (await res.json()) as { files?: { id: string; name: string }[]; nextPageToken?: string; error?: { message?: string } }
    if (!res.ok) throw new Error(/has not been used|disabled/i.test(j.error?.message ?? '') ? 'Google Drive API לא מופעל בפרויקט' : (j.error?.message ?? `HTTP ${res.status}`))
    out.push(...(j.files ?? []))
    if (!j.nextPageToken) break
    page = j.nextPageToken
  }
  return out
}
