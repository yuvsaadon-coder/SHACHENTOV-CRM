// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { parseSummary } from '../../netlify/functions/_summarize'
import { catalogBlock } from '../../netlify/functions/_chatContext'

describe('smart catalog', () => {
  it('parses the model JSON, also inside a code fence or with text around it', () => {
    const r = parseSummary('הנה:\n```json\n{"summary":"פרוטוקול ישיבת ועד","topics":["תקציב","אישור"],"docType":"פרוטוקול","date":"02.08.2023"}\n```')
    expect(r).toEqual({ summary: 'פרוטוקול ישיבת ועד', topics: ['תקציב', 'אישור'], docType: 'פרוטוקול', date: '02.08.2023' })
  })
  it('rejects output without a summary', () => {
    expect(parseSummary('לא יודע')).toBeNull()
    expect(parseSummary('{"topics":["a"]}')).toBeNull()
    expect(parseSummary('{bad json}')).toBeNull()
  })
  it('puts the gist of each file in the catalog', () => {
    const c = catalogBlock([{ name: 'a.docx', chars: 500, text: 'x', summary: 'חוזה עם ספק', docType: 'חוזה', topics: ['ספק'] }, { name: 'b.pdf', chars: 5, text: 'y' }])
    expect(c).toContain('חוזה: חוזה עם ספק [ספק]')
    expect(c).toContain('b.pdf')
  })
})
