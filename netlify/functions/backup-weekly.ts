/**
 * Weekly copy of the system's data to Cloud Storage (backups/YYYY-MM-DD/<collection>.json), Mondays 05:00 Israel time.
 * Skips secrets, login attempts, chats and the regenerable file-text index. Keeps the last 8 copies.
 * This is a safety copy (restore = read the JSON back); it does not replace Firebase's own point-in-time recovery.
 */
import { schedule } from '@netlify/functions'
import { getFirestore, Timestamp, type Firestore } from 'firebase-admin/firestore'
import { getStorage } from 'firebase-admin/storage'
import { initFirebase } from './_indexAuth'

const SKIP = new Set(['userSecrets', 'loginAttempts', 'chatSessions', 'file_texts'])
const KEEP = 8

const plain = (v: unknown): unknown => {
  if (v instanceof Timestamp) return { __ts: v.toMillis() }
  if (Array.isArray(v)) return v.map(plain)
  if (v && typeof v === 'object') {
    const o = v as Record<string, unknown>
    if (typeof o.path === 'string' && typeof o.firestore === 'object') return { __ref: o.path }
    return Object.fromEntries(Object.entries(o).map(([k, x]) => [k, plain(x)]))
  }
  return v
}

async function dump(db: Firestore, bucketName: string, day: string) {
  const bucket = getStorage().bucket(bucketName)
  const report: Record<string, number> = {}
  for (const col of await db.listCollections()) {
    if (SKIP.has(col.id)) continue
    const snap = await col.get()
    const docs = await Promise.all(snap.docs.map(async (d) => {
      // one level of sub-collections (tasks/*/attachments etc.)
      const subs: Record<string, unknown[]> = {}
      for (const sub of await d.ref.listCollections()) subs[sub.id] = (await sub.get()).docs.map((x) => ({ id: x.id, data: plain(x.data()) }))
      return { id: d.id, data: plain(d.data()), ...(Object.keys(subs).length ? { subcollections: subs } : {}) }
    }))
    await bucket.file(`backups/${day}/${col.id}.json`).save(JSON.stringify(docs), { contentType: 'application/json' })
    report[col.id] = docs.length
  }
  await bucket.file(`backups/${day}/_summary.json`).save(JSON.stringify({ at: new Date().toISOString(), report }), { contentType: 'application/json' })
  // keep the newest KEEP copies
  const [files] = await bucket.getFiles({ prefix: 'backups/' })
  const days = [...new Set(files.map((f) => f.name.split('/')[1]).filter(Boolean))].sort()
  for (const old of days.slice(0, Math.max(0, days.length - KEEP))) await bucket.deleteFiles({ prefix: `backups/${old}/` })
  return report
}

export const handler = schedule('0 3 * * 1', async () => {
  try {
    initFirebase()
    const key = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT ?? '{}') as { project_id?: string }
    const r = await dump(getFirestore(), `${key.project_id}.firebasestorage.app`, new Date().toISOString().slice(0, 10))
    console.log('backup-weekly', JSON.stringify(r))
  } catch (e) { console.error('backup-weekly failed', e) }
  return { statusCode: 200 }
})
