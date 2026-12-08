/** HQ presses "pull now": same as the scheduled run. POST {days?} (days = how far back to read). */
import type { Handler } from '@netlify/functions'
import { corsHeaders, handleOptions } from './_cors'
import { requireHq } from './_indexAuth'
import { runLeadsSync } from './_leadsSync'

export const handler: Handler = async (event) => {
  const origin = event.headers['origin']
  const cors = corsHeaders(origin)
  if (event.httpMethod === 'OPTIONS') return handleOptions(origin)
  const reply = (statusCode: number, body: unknown) => ({ statusCode, headers: { ...cors, 'Content-Type': 'application/json; charset=utf-8' }, body: JSON.stringify(body) })
  if (event.httpMethod !== 'POST') return reply(405, { error: 'Method Not Allowed' })
  const auth = await requireHq(event)
  if (!auth.ok) return reply(auth.status, { error: auth.error })
  let days: number | undefined
  try { const d = Number((JSON.parse(event.body ?? '{}') as { days?: number }).days); if (d > 0) days = Math.min(d, 400) } catch { /* default */ }
  try { return reply(200, { results: await runLeadsSync(auth.db, { days }) }) }
  catch (e) { return reply(500, { error: `המשיכה נכשלה: ${e instanceof Error ? e.message : String(e)}` }) }
}
