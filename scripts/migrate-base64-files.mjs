/**
 * Moves files that were stored INSIDE Firestore documents as base64 ("data:...") to Cloud Storage,
 * and replaces the field with a normal download link. Collection: hq_knowledge (field fileUrl).
 * Before changing anything with --apply it saves every original value to a backup file.
 *
 * Usage: FIREBASE_SERVICE_ACCOUNT_PATH=key.json node scripts/migrate-base64-files.mjs [--apply] [--backup=file.json]  (keep the backup OUT of git)
 */
import { cert, initializeApp } from 'firebase-admin/app'
import { getFirestore } from 'firebase-admin/firestore'
import { getStorage } from 'firebase-admin/storage'
import { readFileSync, writeFileSync } from 'fs'
import { randomUUID } from 'crypto'

const APPLY = process.argv.includes('--apply')
const BACKUP = (process.argv.find((a) => a.startsWith('--backup=')) ?? '--backup=base64-backup.json').split('=')[1]
const SA = process.env.FIREBASE_SERVICE_ACCOUNT_PATH
if (!SA) throw new Error('Set FIREBASE_SERVICE_ACCOUNT_PATH')
const key = JSON.parse(readFileSync(SA, 'utf8'))
initializeApp({ credential: cert(key) })
const db = getFirestore()
const bucket = getStorage().bucket(`${key.project_id}.firebasestorage.app`)

const EXT = { 'application/pdf': 'pdf', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'docx', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': 'xlsx', 'text/plain': 'txt', 'image/png': 'png', 'image/jpeg': 'jpg', 'application/msword': 'doc' }
const withExt = (name, mime) => (/\.[A-Za-z0-9]{2,5}$/.test(name) || !EXT[mime] ? name : `${name}.${EXT[mime]}`)
const safe = (s) => String(s || 'file').replace(/[\\/:*?"<>|#%]+/g, '_').slice(0, 120)
const snap = await db.collection('hq_knowledge').get()
const todo = snap.docs.filter((d) => typeof d.data().fileUrl === 'string' && d.data().fileUrl.startsWith('data:'))
console.log(`${todo.length} files stored inside documents (of ${snap.size} documents)`)

const backup = {}
let ok = 0, bad = 0
for (const d of todo) {
  const x = d.data()
  const m = /^data:([^;,]*)(;base64)?,(.*)$/s.exec(x.fileUrl)
  if (!m) { console.log('SKIP (unreadable data url):', d.id); bad++; continue }
  const mime = m[1] || 'application/octet-stream'
  const bytes = m[2] ? Buffer.from(m[3], 'base64') : Buffer.from(decodeURIComponent(m[3]))
  const name = withExt(safe(x.fileName || x.title || d.id), mime)
  const path = `hq_knowledge/${d.id}/${name}`
  console.log(`${APPLY ? 'move' : 'would move'} ${d.id} | ${x.title ?? ''} | ${name} | ${mime} | ${(bytes.length / 1024).toFixed(0)} KB -> ${path}`)
  if (!APPLY) { ok++; continue }
  backup[d.id] = x.fileUrl
  writeFileSync(BACKUP, JSON.stringify(backup))
  const token = randomUUID()
  await bucket.file(path).save(bytes, { contentType: mime, metadata: { metadata: { firebaseStorageDownloadTokens: token } } })
  const url = `https://firebasestorage.googleapis.com/v0/b/${bucket.name}/o/${encodeURIComponent(path)}?alt=media&token=${token}`
  await d.ref.update({ fileUrl: url, fileStorageMigrated: true })
  ok++
}
console.log(`${APPLY ? 'Moved' : 'Would move'} ${ok}, skipped ${bad}${APPLY ? `. Backup of the originals: ${BACKUP}` : '. Nothing was changed (dry run).'}`)
