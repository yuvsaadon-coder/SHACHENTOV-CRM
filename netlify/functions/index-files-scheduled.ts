/**
 * Keeps the HQ chatbot's file index current without anyone pressing a button:
 * every 15 minutes it reads any new or changed uploaded file (Word / Excel / text PDFs).
 * Scanned PDFs (which cost money to transcribe) are still started by an HQ user on purpose.
 * Runs with the server's own credentials; it has no public input.
 */
import { schedule } from '@netlify/functions'
import { getFirestore } from 'firebase-admin/firestore'
import { initFirebase } from './_indexAuth'
import { runIndex } from './_indexRunner'
import { summarizeMissing } from './_summarize'
import staticFiles from './_staticFiles.json'

export const handler = schedule('*/15 * * * *', async () => {
  const origin = (process.env.URL ?? process.env.DEPLOY_URL ?? '').replace(/\/$/, '')
  if (!origin) { console.error('index-files-scheduled: no site URL in environment'); return { statusCode: 500 } }
  try {
    initFirebase()
    const r = await runIndex(getFirestore(), origin, staticFiles as string[], {
      ocr: false, onlyScanned: false, force: false, budgetMs: 10_000, concurrency: 3,
    })
    console.log('index-files-scheduled', JSON.stringify(r))
    const sm = await summarizeMissing(getFirestore(), 12_000, 3)
    console.log('summaries', JSON.stringify(sm))
  } catch (err) {
    console.error('index-files-scheduled failed', err)
  }
  return { statusCode: 200 }
})
