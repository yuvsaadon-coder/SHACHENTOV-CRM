/**
 * Registers the branches' volunteer sign-up response sheets (lead_sources) so the sync can read them.
 * Usage: FIREBASE_SERVICE_ACCOUNT_PATH=key.json node scripts/seed-lead-sources.mjs [--apply]
 * To add a branch: add a line below (spreadsheet id is the long id in the sheet's address) and run again.
 */
import { cert, initializeApp } from 'firebase-admin/app'
import { getFirestore } from 'firebase-admin/firestore'
import { readFileSync } from 'fs'

const SOURCES = [
  { id: 'gilah', label: 'טופס הצטרפות סניף גילה', spreadsheetId: '1gMuwLMzuBZXxpjvEus2XthPE2__dsMlZR_sqGNVuUZY', branchId: 't8aNfMJ1Y0OS7iHvkAVa' }, // סלי מזון - ירושלים גילה
  { id: 'ramot', label: 'טופס הצטרפות סניף רמות', spreadsheetId: '1qp7knoGuWuHRvcfQEO8ZnXWrYZnkzeM576j94v7sOlo', branchId: 'TziNLyKLzvUAaXkGH7qR' }, // סלי מזון - ירושלים רמות
]
const APPLY = process.argv.includes('--apply')
initializeApp({ credential: cert(JSON.parse(readFileSync(process.env.FIREBASE_SERVICE_ACCOUNT_PATH, 'utf8'))) })
const db = getFirestore()
for (const s of SOURCES) {
  const b = (await db.collection('branches').doc(s.branchId).get()).data()
  if (!b) { console.log('SKIP (branch not found):', s.id); continue }
  console.log(`${APPLY ? 'set' : 'would set'} ${s.id}: ${s.label} -> ${b.name}`)
  if (APPLY) await db.collection('lead_sources').doc(s.id).set({ label: s.label, spreadsheetId: s.spreadsheetId, branchId: s.branchId, enabled: true }, { merge: true })
}
