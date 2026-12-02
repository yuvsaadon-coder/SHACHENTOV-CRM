/**
 * The chatbot's "smart catalog": a short summary, topics and document type for every indexed file,
 * written once by a small model and stored on the file's file_texts document. The bot sees the gist of
 * ALL files cheaply and then reads only the relevant ones in full. Re-done only when a file changes.
 */
import type { Firestore } from 'firebase-admin/firestore'
import { FieldValue } from 'firebase-admin/firestore'

export const SUMMARY_VERSION = 1
const MODEL = 'claude-haiku-5-5'
const INPUT_CHARS = 12_000
const MIN_CHARS = 200

export interface FileSummary { summary: string; topics: string[]; docType: string; date: string }

/** The model is asked for JSON; tolerate code fences or text around it. */
export function parseSummary(raw: string): FileSummary | null {
  const m = /\{[\s\S]*\}/.exec(raw)
  if (!m) return null
  try {
    const o = JSON.parse(m[0]) as Record<string, unknown>
    const summary = typeof o.summary === 'string' ? o.summary.trim().slice(0, 600) : ''
    if (!summary) return null
    const topics = Array.isArray(o.topics) ? o.topics.filter((t): t is string => typeof t === 'string').map((t) => t.trim()).filter(Boolean).slice(0, 8) : []
    return {
      summary,
      topics,
      docType: typeof o.docType === 'string' ? o.docType.trim().slice(0, 40) : '',
      date: typeof o.date === 'string' ? o.date.trim().slice(0, 40) : '',
    }
  } catch { return null }
}

export async function summarizeText(name: string, text: string, apiKey: string): Promise<FileSummary> {
  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-api-key': apiKey, 'anthropic-version': '2023-06-01' },
    body: JSON.stringify({
      model: MODEL,
      max_tokens: 500,
      system: 'אתה מסכם מסמכים של עמותה לצורך חיפוש. החזר JSON בלבד, בלי טקסט נוסף, בשדות: summary (2-4 משפטים בעברית: על מה המסמך, מה מרכזי בו, מי/מה מוזכר), topics (עד 8 מילות מפתח קצרות), docType (למשל פרוטוקול, חוזה, דוח כספי, נוהל, טופס, הצעת מחיר, מצגת, אחר), date (תאריך המסמך אם מופיע, אחרת מחרוזת ריקה). אל תמציא מידע שאינו בטקסט.',
      messages: [{ role: 'user', content: `שם הקובץ: ${name}\n\n${text.slice(0, INPUT_CHARS)}` }],
    }),
  })
  if (!res.ok) throw new Error(`Anthropic ${res.status}`)
  const body = (await res.json()) as { content?: { type: string; text?: string }[] }
  const parsed = parseSummary(body.content?.find((c) => c.type === 'text')?.text ?? '')
  if (!parsed) throw new Error('summary not parseable')
  return parsed
}

/** Summarizes indexed files that have no up-to-date summary, until the time budget runs out. */
export async function summarizeMissing(db: Firestore, budgetMs: number, concurrency = 3): Promise<{ done: number; failed: number; remaining: number }> {
  const apiKey = process.env.ANTHROPIC_API_KEY
  if (!apiKey) return { done: 0, failed: 0, remaining: 0 }
  const snap = await db.collection('file_texts').select('name', 'sourceHash', 'chars', 'summaryHash', 'summaryVersion', 'summaryFailedHash').get()
  const queue = snap.docs.filter((d) => {
    const x = d.data() as { chars?: number; sourceHash?: string; summaryHash?: string; summaryVersion?: number; summaryFailedHash?: string }
    if ((x.chars ?? 0) < MIN_CHARS) return false
    if (x.summaryFailedHash === x.sourceHash) return false
    return x.summaryHash !== x.sourceHash || x.summaryVersion !== SUMMARY_VERSION
  })
  const started = Date.now()
  let next = 0, done = 0, failed = 0
  const worker = async () => {
    while (next < queue.length && Date.now() - started < budgetMs) {
      const d = queue[next++]
      try {
        const full = (await d.ref.get()).data() as { name?: string; text?: string; sourceHash?: string }
        if (!full.text) continue
        const s = await summarizeText(full.name ?? 'קובץ', full.text, apiKey)
        await d.ref.update({ ...s, summaryHash: full.sourceHash ?? null, summaryVersion: SUMMARY_VERSION, summarizedAt: FieldValue.serverTimestamp() })
        done++
      } catch (e) {
        failed++
        console.error('summarize failed', d.id, e instanceof Error ? e.message : e)
        // do not retry the same version of a file forever
        const h = (d.data() as { sourceHash?: string }).sourceHash
        if (e instanceof Error && e.message.includes('not parseable')) await d.ref.update({ summaryFailedHash: h ?? null })
      }
    }
  }
  await Promise.all(Array.from({ length: concurrency }, worker))
  return { done, failed, remaining: Math.max(0, queue.length - next) }
}
