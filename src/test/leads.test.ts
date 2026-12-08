// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { colLetter, heardBucket, mapColumns, normPhone, parseRows, toMs } from '../../netlify/functions/_leadsCore'
import { computeStats, isStuck, monthCheckDue } from '../lib/leadStats'

const DAY = 86400_000
// serial 46000 = 2025-12-09 (days since 1899-12-30)
describe('lead sheets', () => {
  it('reads Google serial dates and d/m/yyyy strings the same way', () => {
    expect(toMs(46000)).toBe(Date.UTC(2025, 11, 9))
    expect(toMs('17/11/2026 18:55:30')).toBe(Date.UTC(2026, 10, 17, 18, 55, 30))
    expect(toMs('')).toBeNull()
  })
  it('normalises phones', () => {
    expect(normPhone('050-123 4567')).toBe('0501234567')
    expect(normPhone('+972 50 123 4567')).toBe('0501234567')
    expect(normPhone('501234567')).toBe('0501234567')
  })
  it('finds columns by header in both branch layouts and keeps [CRM] columns apart', () => {
    const gilah = mapColumns(['חותמת זמן', 'כתובת אימייל', 'שם המתנדב', 'מספר טלפון ליצירת קשר', 'במה תרצה להתנדב?', 'האם יש לך רכב?', 'איך הגעת אלינו?', 'תשובת המתנדבים בשיחה', 'תאריך שיחה', '[CRM] סטטוס'])
    expect(gilah).toMatchObject({ timestamp: 0, email: 1, name: 2, phone: 3, interests: 4, car: 5, heard: 6 })
    expect(gilah.manual).toEqual([7, 8])
    expect(gilah.crm.status).toBe(9)
    const ramot = mapColumns(['Timestamp', 'Email Address', 'שם המתנדב', 'מספר טלפון ליצירת קשר', 'כתובת מייל', 'במה תרצה להתנדב?', 'האם יש לך רכב?', 'כיצד הגעת אלינו?', 'האם דיברתי איתה/ו?', 'האם ת/יגיע?'])
    expect(ramot).toMatchObject({ timestamp: 0, email: 1, name: 2, phone: 3, heard: 7 })
    expect(ramot.manual).toEqual([8, 9])
    expect(ramot.crm.status).toBe(-1)
  })
  it('parses rows from the last N days only, with stable ids', () => {
    const now = Date.UTC(2026, 11, 8)
    const serial = (ms: number) => ms / DAY + 25569
    const rows = [
      ['חותמת זמן', 'שם המתנדב', 'מספר טלפון', 'איך הגעת אלינו?'],
      [serial(now - 3 * DAY), 'דנה', '050-1111111', 'חברה סיפרה לי'],
      [serial(now - 40 * DAY), 'ישן', '050-2222222', 'פייסבוק'],
      [serial(now - 1 * DAY), '', '', ''],
    ]
    const a = parseRows('src1', rows, now - 14 * DAY)
    expect(a.leads).toHaveLength(1)
    expect(a.leads[0]).toMatchObject({ name: 'דנה', phone: '0501111111', row: 2, heardBucket: 'חבר/ה או מכר' })
    expect(parseRows('src1', rows, now - 14 * DAY).leads[0].id).toBe(a.leads[0].id)
    expect(parseRows('src2', rows, now - 14 * DAY).leads[0].id).not.toBe(a.leads[0].id)
  })
  it('groups where people heard about us', () => {
    expect(heardBucket('ראיתי בפייסבוק')).toBe('פייסבוק')
    expect(heardBucket('')).toBe('לא צוין')
    expect(heardBucket('בשנת שירות')).toContain('שנת שירות')
    expect(heardBucket('משהו אחר לגמרי')).toBe('אחר')
  })
  it('column letters', () => { expect([colLetter(0), colLetter(25), colLetter(26), colLetter(27)]).toEqual(['A', 'Z', 'AA', 'AB']) })
})

describe('lead statistics', () => {
  const now = Date.UTC(2026, 11, 8)
  const L = (o: Partial<Parameters<typeof computeStats>[0][number]>) => ({ branchId: 'b1', submittedAtMs: now - 3 * DAY, status: 'הועבר לרכז', heardBucket: 'פייסבוק', ...o })
  it('stuck and month-check rules', () => {
    expect(isStuck(L({ submittedAtMs: now - 8 * DAY }), now)).toBe(true)
    expect(isStuck(L({ submittedAtMs: now - 8 * DAY, status: 'נוצר קשר' }), now)).toBe(false)
    expect(monthCheckDue(L({ arrivedAtMs: now - 31 * DAY }), now)).toBe(true)
    expect(monthCheckDue(L({ arrivedAtMs: now - 31 * DAY, monthCheck: 'continued' }), now)).toBe(false)
    expect(monthCheckDue(L({ arrivedAtMs: now - 5 * DAY }), now)).toBe(false)
  })
  it('funnel, sources, branches, response time and one-month result', () => {
    const leads = [
      L({ status: 'הגיע', arrivedAtMs: now - 40 * DAY, monthCheck: 'continued', submittedAtMs: now - 60 * DAY, statusHistory: [{ status: 'הועבר לרכז', atMs: now - 60 * DAY }, { status: 'נוצר קשר', atMs: now - 58 * DAY }, { status: 'הגיע', atMs: now - 40 * DAY }] }),
      L({ status: 'לא ענה', heardBucket: 'חבר/ה או מכר', branchId: 'b2', statusHistory: [{ status: 'לא ענה', atMs: now - 2 * DAY }] }),
      L({ submittedAtMs: now - 20 * DAY }),
      L({ submittedAtMs: now - 400 * DAY }),
    ]
    const s = computeStats(leads, 90, now)
    expect(s.total).toBe(3)
    expect(s.trackable).toBe(3)
    expect(s.handled).toBe(2)
    expect(s.stuck).toBe(1)
    expect(s.funnel).toMatchObject({ contacted: 2, arrived: 1, noAnswer: 1 })
    expect(s.bySource.find((x) => x.source === 'פייסבוק')).toEqual({ source: 'פייסבוק', total: 2, arrived: 1 })
    expect(s.avgDaysToFirstContact).toBe(1.5)
    expect(s.month).toEqual({ due: 1, continued: 1, stopped: 0, unchecked: 0 })
    expect(computeStats(leads, 90, now, 'b2').total).toBe(1)
  })
})

describe('imported history', () => {
  const now = Date.UTC(2026, 11, 8)
  it('counts by source and branch but is never stuck, handled or in the funnel', () => {
    const old = { branchId: 'b1', submittedAtMs: now - 100 * DAY, status: 'הועבר לרכז', heardBucket: 'פייסבוק', historical: true }
    expect(isStuck(old, now)).toBe(false)
    const s = computeStats([old, old, { branchId: 'b1', submittedAtMs: now - DAY, status: 'נוצר קשר', heardBucket: 'פייסבוק' }], 365, now)
    expect(s).toMatchObject({ total: 3, trackable: 1, handled: 1, stuck: 0 })
    expect(s.bySource[0]).toMatchObject({ source: 'פייסבוק', total: 3 })
    expect(s.byBranch[0]).toMatchObject({ total: 3, trackable: 1 })
  })
})

import { areaFromSheetName, branchForArea } from '../../netlify/functions/_leadsCore'
describe('finding branch sheets', () => {
  const branches = [
    { id: 'f1', name: 'סלי מזון - ירושלים גילה' }, { id: 'y1', name: 'מועדון נוער - גילה' },
    { id: 'f2', name: 'סלי מזון - ירושלים רמות' }, { id: 'y2', name: 'מועדון נוער - רמות' },
    { id: 'f3', name: 'סלי מזון - בית שמש' }, { id: 'y3', name: 'מועדון נוער - קרית מנחם' },
  ]
  it('reads the area from the sheet name', () => {
    expect(areaFromSheetName('טופס הצטרפות סניף גילה (Responses)')).toBe('גילה')
    expect(areaFromSheetName('טופס הצטרפות סניף בית שמש (תגובות)')).toBe('בית שמש')
    expect(areaFromSheetName('הרשמה לשבת (תגובות)')).toBeNull()
    expect(areaFromSheetName('טופס הצטרפות סניף קרית מנחם')).toBeNull() // the form itself, not its responses
  })
  it('picks the food-basket branch and flags what is unclear', () => {
    expect(branchForArea('בית שמש', branches)).toEqual({ id: 'f3', ambiguous: false })
    expect(branchForArea('גילה', branches)).toEqual({ id: 'f1', ambiguous: false })
    expect(branchForArea('קרית מנחם', branches)).toEqual({ id: 'y3', ambiguous: false })
    expect(branchForArea('אילת', branches)).toBeNull()
  })
})

import { buildTrackedLink } from '../lib/trackedLinks'
describe('tracked links', () => {
  it('adds utm tags and a pre-filled form answer', () => {
    const u = new URL(buildTrackedLink({ url: 'https://example.org/join', channel: 'facebook', campaign: 'Winter Drive' }))
    expect(u.searchParams.get('utm_source')).toBe('facebook')
    expect(u.searchParams.get('utm_medium')).toBe('social')
    expect(u.searchParams.get('utm_campaign')).toBe('winter-drive')
    const f = new URL(buildTrackedLink({ url: 'https://docs.google.com/forms/d/e/abc/viewform', channel: 'event', campaign: 'qr1', formEntryId: '123456' }))
    expect(f.searchParams.get('entry.123456')).toBe('event/qr1')
    expect(f.searchParams.get('usp')).toBe('pp_url')
  })
  it('returns nothing for a broken address', () => { expect(buildTrackedLink({ url: 'not a url', channel: 'facebook' })).toBe('') })
})
