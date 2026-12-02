import { corsHeaders, handleOptions } from './_cors'
import { requireHq } from './_indexAuth'
import type { Handler, HandlerEvent } from '@netlify/functions'

const ANTHROPIC_API_KEY = process.env.ANTHROPIC_API_KEY ?? ''

const MAX_TITLE = 300

export const handler: Handler = async (event: HandlerEvent) => {
  const origin = event.headers['origin']
  if (event.httpMethod === 'OPTIONS') return handleOptions(origin)
  const cors = corsHeaders(origin)
  if (event.httpMethod !== 'POST') {
    return { statusCode: 405, headers: cors, body: 'Method not allowed' }
  }

  // Without this anyone on the internet could spend the Anthropic key through this endpoint.
  const auth = await requireHq(event)
  if (!auth.ok) return { statusCode: auth.status, headers: cors, body: JSON.stringify({ error: auth.error }) }

  try {
    const { title } = JSON.parse(event.body ?? '{}') as { title?: string }
    if (!title || typeof title !== 'string') {
      return { statusCode: 400, headers: cors, body: JSON.stringify({ error: 'title required' }) }
    }
    if (title.length > MAX_TITLE) {
      return { statusCode: 400, headers: cors, body: JSON.stringify({ error: 'title too long' }) }
    }

    const prompt = `אתה כותב סיכומי מאמרים בעברית עבור ארגון התנדבות בישראל בשם "שכן טוב" שמפעיל סניפי חלוקת מזון ובתי קפה קהילתיים.

כתוב סיכום בעברית למאמר/מסמך הבא:
כותרת: "${title}"

הסיכום צריך לכלול:
1. תיאור קצר של תוכן המסמך (2-3 משפטים)
2. נקודות מרכזיות (3-5 נקודות, מסומנות ב•)
3. טיפים מעשיים לשכן טוב (2-3 טיפים, מסומנים ב•)

כתוב בעברית ישירה ומעשית. אל תוסיף כותרות כמו "סיכום" בראש - התחל ישירות בתיאור.`

    const res = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': ANTHROPIC_API_KEY,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify({
        model: 'claude-haiku-5-5',
        max_tokens: 1024,
        messages: [{ role: 'user', content: prompt }],
      }),
    })

    if (!res.ok) {
      console.error('summarize-article: Anthropic error', res.status, await res.text())
      return { statusCode: 502, headers: cors, body: JSON.stringify({ error: 'AI error' }) }
    }

    const data = await res.json() as { content: Array<{ type: string; text: string }> }
    const summary = data.content.find((c) => c.type === 'text')?.text ?? ''

    return {
      statusCode: 200,
      headers: { ...cors, 'Content-Type': 'application/json' },
      body: JSON.stringify({ summary }),
    }
  } catch (e) {
    console.error('summarize-article failed', e)
    return { statusCode: 500, headers: cors, body: JSON.stringify({ error: 'server error' }) }
  }
}
