/**
 * AI insights about the volunteer pipeline. HQ only. The model gets only COUNTS (no names, phones or emails).
 *   POST {days: 30|90|180|365}
 */
import type { Handler } from '@netlify/functions'
import { corsHeaders, handleOptions } from './_cors'
import { requireHq } from './_indexAuth'
import { computeStats, type LeadLite } from '../../src/lib/leadStats'

export const handler: Handler = async (event) => {
  const origin = event.headers['origin']
  const cors = corsHeaders(origin)
  if (event.httpMethod === 'OPTIONS') return handleOptions(origin)
  const reply = (statusCode: number, body: unknown) => ({ statusCode, headers: { ...cors, 'Content-Type': 'application/json; charset=utf-8' }, body: JSON.stringify(body) })
  if (event.httpMethod !== 'POST') return reply(405, { error: 'Method Not Allowed' })
  const auth = await requireHq(event)
  if (!auth.ok) return reply(auth.status, { error: auth.error })
  const apiKey = process.env.ANTHROPIC_API_KEY
  if (!apiKey) return reply(500, { error: 'משתנה הסביבה ANTHROPIC_API_KEY חסר ב-Netlify.' })

  const days = Math.min(365, Math.max(7, Number((JSON.parse(event.body ?? '{}') as { days?: number }).days ?? 90)))
  const snap = await auth.db.collection('volunteer_leads').where('submittedAtMs', '>=', Date.now() - days * 86400_000).get()
  const leads = snap.docs.map((d) => d.data() as LeadLite)
  if (leads.length < 5) return reply(200, { text: 'אין מספיק פניות בתקופה הזו כדי להסיק מסקנות (פחות מ-5).', days, total: leads.length })

  const branchNames = new Map((await auth.db.collection('branches').get()).docs.map((d) => [d.id, (d.data() as { name?: string }).name ?? d.id]))
  const stats = computeStats(leads, days)
  const data = { ...stats, byBranch: stats.byBranch.map((b) => ({ ...b, branch: branchNames.get(b.branchId) ?? b.branchId, branchId: undefined })) }

  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-api-key': apiKey, 'anthropic-version': '2023-06-01' },
    body: JSON.stringify({
      model: 'claude-haiku-5-5', max_tokens: 1500,
      system: 'אתה אנליסט של עמותת שכן טוב. קיבלת נתוני מצטברים של פניות מתנדבים (אין שמות ופרטים אישיים). כתוב בעברית, קצר ומעשי, תובנות לצוות המטה: (1) מה קורה בתהליך ואיפה פניות נתקעות, (2) מאיפה מתנדבים מגיעים ואילו ערוצים מביאים גם מתנדבים שבאמת מגיעים, (3) הבדלים בין סניפים, (4) 3 המלצות לפעולה. השתמש רק במספרים שקיבלת, ואל תמציא. אם מדגם קטן, ציין שהמסקנות זהירות. עד 1800 תווים, בלי לחתוך באמצע משפט.',
      messages: [{ role: 'user', content: `תקופה: ${days} ימים אחרונים.\nנתונים (JSON):\n${JSON.stringify(data)}\n\nשדות: total=סך פניות, handled=טופלו, stuck=תקועות מעל 7 ימים, funnel=כמה הגיעו לכל שלב, bySource=מקורות הגעה, avgDaysToFirstContact=ימים עד טיפול ראשון, month=מתוך מי שהגיעו לפני 30 יום ומעלה, כמה המשיכו.` }],
    }),
  })
  if (!res.ok) return reply(502, { error: `שגיאת Anthropic API (${res.status})` })
  const j = (await res.json()) as { content?: { type: string; text?: string }[]; stop_reason?: string }
  const text = j.content?.find((c) => c.type === 'text')?.text?.trim()
  if (!text) return reply(502, { error: 'לא התקבלה תשובה מהמודל.' })
  return reply(200, { text, days, total: leads.length, truncated: j.stop_reason === 'max_tokens' })
}
