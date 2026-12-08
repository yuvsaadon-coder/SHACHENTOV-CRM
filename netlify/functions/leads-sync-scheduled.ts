/** Sundays and Wednesdays 07:00 (Israel winter time): pull new volunteer sign-ups from the branch form sheets. */
import { schedule } from '@netlify/functions'
import { getFirestore } from 'firebase-admin/firestore'
import { initFirebase } from './_indexAuth'
import { runLeadsSync } from './_leadsSync'

export const handler = schedule('0 5 * * 0,3', async () => {
  try {
    initFirebase()
    const r = await runLeadsSync(getFirestore())
    console.log('leads-sync', JSON.stringify(r))
  } catch (e) { console.error('leads-sync failed', e) }
  return { statusCode: 200 }
})
