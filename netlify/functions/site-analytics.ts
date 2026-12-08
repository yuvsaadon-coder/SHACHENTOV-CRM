/**
 * Website traffic from Google Analytics 4 (read only, HQ only): where visitors come from, visits to the donation
 * page, and clicks on links that leave the site (JGive, Google Forms).
 *   POST {days}
 * Needs: the Analytics Data API enabled in the Google Cloud project, and the server account added to the GA4
 * property as a Viewer.
 */
import type { Handler } from '@netlify/functions'
import { JWT } from 'google-auth-library'
import { corsHeaders, handleOptions } from './_cors'
import { requireHq } from './_indexAuth'

const PROPERTY = process.env.GA4_PROPERTY_ID || '568311203'

interface Row { dimensionValues?: { value: string }[]; metricValues?: { value: string }[] }

async function report(token: string, body: object): Promise<Row[]> {
  const res = await fetch(`https://analyticsdata.googleapis.com/v1beta/properties/${PROPERTY}:runReport`, {
    method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  })
  const j = (await res.json().catch(() => ({}))) as { rows?: Row[]; error?: { message?: string } }
  if (!res.ok) {
    const m = j.error?.message ?? `HTTP ${res.status}`
    throw new Error(/has not been used|disabled/i.test(m) ? 'Google Analytics Data API לא מופעל בפרויקט' : res.status === 403 ? 'אין הרשאת צפייה ב-GA4 (חשבון השרת לא נוסף כ-Viewer)' : m)
  }
  return j.rows ?? []
}

export const handler: Handler = async (event) => {
  const origin = event.headers['origin']
  const cors = corsHeaders(origin)
  if (event.httpMethod === 'OPTIONS') return handleOptions(origin)
  const reply = (statusCode: number, body: unknown) => ({ statusCode, headers: { ...cors, 'Content-Type': 'application/json; charset=utf-8' }, body: JSON.stringify(body) })
  if (event.httpMethod !== 'POST') return reply(405, { error: 'Method Not Allowed' })
  const auth = await requireHq(event)
  if (!auth.ok) return reply(auth.status, { error: auth.error })

  const days = Math.min(365, Math.max(7, Number((JSON.parse(event.body ?? '{}') as { days?: number }).days ?? 30)))
  const dateRanges = [{ startDate: `${days}daysAgo`, endDate: 'today' }]
  try {
    const key = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT ?? '{}') as { client_email: string; private_key: string }
    const token = (await new JWT({ email: key.client_email, key: key.private_key, scopes: ['https://www.googleapis.com/auth/analytics.readonly'] }).getAccessToken()).token
    if (!token) throw new Error('no Google access token')
    const [sources, donation, outbound] = await Promise.all([
      report(token, { dateRanges, dimensions: [{ name: 'sessionSourceMedium' }], metrics: [{ name: 'sessions' }, { name: 'totalUsers' }], orderBys: [{ metric: { metricName: 'sessions' }, desc: true }], limit: 12 }),
      report(token, { dateRanges, dimensions: [{ name: 'sessionSourceMedium' }], metrics: [{ name: 'screenPageViews' }], limit: 8,
        dimensionFilter: { orFilter: { expressions: [
          { filter: { fieldName: 'pagePath', stringFilter: { matchType: 'CONTAINS', value: 'תרומות' } } },
          { filter: { fieldName: 'pagePath', stringFilter: { matchType: 'CONTAINS', value: '%D7%AA%D7%A8%D7%95%D7%9E%D7%95%D7%AA' } } },
          { filter: { fieldName: 'pagePath', stringFilter: { matchType: 'CONTAINS', value: 'donat' } } },
        ] } }, orderBys: [{ metric: { metricName: 'screenPageViews' }, desc: true }] }),
      report(token, { dateRanges, dimensions: [{ name: 'linkDomain' }, { name: 'sessionSourceMedium' }], metrics: [{ name: 'eventCount' }], limit: 20,
        dimensionFilter: { filter: { fieldName: 'eventName', stringFilter: { matchType: 'EXACT', value: 'click' } } }, orderBys: [{ metric: { metricName: 'eventCount' }, desc: true }] }),
    ])
    const n = (r: Row, i: number) => Number(r.metricValues?.[i]?.value ?? 0)
    const d = (r: Row, i: number) => r.dimensionValues?.[i]?.value ?? ''
    return reply(200, {
      days,
      sources: sources.map((r) => ({ source: d(r, 0), sessions: n(r, 0), users: n(r, 1) })),
      donationPage: donation.map((r) => ({ source: d(r, 0), views: n(r, 0) })),
      outbound: outbound.map((r) => ({ domain: d(r, 0), source: d(r, 1), clicks: n(r, 0) })).filter((x) => x.domain),
    })
  } catch (e) { return reply(502, { error: e instanceof Error ? e.message : String(e) }) }
}
