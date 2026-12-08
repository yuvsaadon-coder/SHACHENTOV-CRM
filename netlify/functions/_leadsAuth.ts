import type { HandlerEvent } from '@netlify/functions'
import { getAuth } from 'firebase-admin/auth'
import { getFirestore, type Firestore } from 'firebase-admin/firestore'
import { initFirebase } from './_indexAuth'

export type LeadCaller = { ok: true; db: Firestore; uid: string; role: string; name: string } | { ok: false; status: number; error: string }

/** Any signed-in active person with access (HQ staff or coordinator). */
export async function requireCaller(event: HandlerEvent): Promise<LeadCaller> {
  const h = event.headers['authorization'] ?? ''
  const idToken = h.startsWith('Bearer ') ? h.slice(7) : ''
  if (!idToken) return { ok: false, status: 401, error: 'לא מחובר — התחבר מחדש ונסה שוב.' }
  try { initFirebase() } catch { return { ok: false, status: 500, error: 'משתנה הסביבה FIREBASE_SERVICE_ACCOUNT חסר או שגוי.' } }
  let uid: string
  try { uid = (await getAuth().verifyIdToken(idToken)).uid } catch { return { ok: false, status: 401, error: 'ההתחברות פגה — רענן ונסה שוב.' } }
  const db = getFirestore()
  const u = (await db.collection('users').doc(uid).get()).data() as { role?: string; active?: boolean; name?: string } | undefined
  if (!u || u.active === false || ['', 'none'].includes(u.role ?? '')) return { ok: false, status: 403, error: 'אין הרשאה.' }
  return { ok: true, db, uid, role: u.role ?? '', name: u.name ?? '' }
}
