import { MONTH_CHECK_DAYS, STUCK_DAYS, isHandled } from './leadStatus'

const DAY = 86400_000

export interface LeadLite {
  branchId: string
  submittedAtMs: number
  status?: string
  heardBucket?: string
  /** exact channel from a tracked link, when the form had it */
  trackedSource?: string
  arrivedAtMs?: number | null
  monthCheck?: string | null
  statusHistory?: { status: string; atMs: number }[]
  /** imported only for analysis: counted by source and branch, but not as a follow-up item */
  historical?: boolean
}

export const PERIODS = [
  { key: '30', days: 30, label: 'חודש אחרון' },
  { key: '90', days: 90, label: '3 חודשים' },
  { key: '180', days: 180, label: 'חצי שנה' },
  { key: '365', days: 365, label: 'שנה' },
] as const
export type PeriodKey = (typeof PERIODS)[number]['key']

export interface LeadStats {
  total: number
  /** inquiries that are followed up (everything except imported history) */
  trackable: number
  handled: number
  stuck: number
  /** how many reached each stage at least once */
  funnel: { contacted: number; scheduled: number; arrived: number; irrelevant: number; noAnswer: number }
  bySource: { source: string; total: number; arrived: number }[]
  byBranch: { branchId: string; total: number; trackable: number; handled: number; stuck: number; arrived: number }[]
  /** average days from sign-up to the first action; null when nobody was handled yet */
  avgDaysToFirstContact: number | null
  /** of those who arrived at least 30 days ago */
  month: { due: number; continued: number; stopped: number; unchecked: number }
}

const reached = (l: LeadLite, st: string) => l.status === st || !!l.statusHistory?.some((h) => h.status === st)

export function isStuck(l: LeadLite, now: number): boolean {
  return !l.historical && (l.status === 'הועבר לרכז' || l.status === 'חדש') && now - l.submittedAtMs > STUCK_DAYS * DAY
}

export function monthCheckDue(l: LeadLite, now: number): boolean {
  return !l.historical && !!l.arrivedAtMs && !l.monthCheck && now - l.arrivedAtMs >= MONTH_CHECK_DAYS * DAY
}

export function computeStats(all: LeadLite[], days: number, now = Date.now(), branchId?: string): LeadStats {
  const leads = all.filter((l) => now - l.submittedAtMs <= days * DAY && (!branchId || l.branchId === branchId))
  const src = new Map<string, { total: number; arrived: number }>()
  const br = new Map<string, { total: number; trackable: number; handled: number; stuck: number; arrived: number }>()
  const delays: number[] = []
  const month = { due: 0, continued: 0, stopped: 0, unchecked: 0 }
  const funnel = { contacted: 0, scheduled: 0, arrived: 0, irrelevant: 0, noAnswer: 0 }
  let handled = 0, stuck = 0, trackable = 0

  for (const l of leads) {
    const hist = !!l.historical
    const h = !hist && isHandled(l.status), s = isStuck(l, now), arrived = reached(l, 'הגיע')
    if (!hist) trackable++
    if (h) handled++
    if (s) stuck++
    if (!hist) {
    if (reached(l, 'נוצר קשר') || reached(l, 'לא ענה') || reached(l, 'שובץ') || arrived) funnel.contacted++
    if (reached(l, 'שובץ') || arrived) funnel.scheduled++
    if (arrived) funnel.arrived++
    if (l.status === 'לא רלוונטי') funnel.irrelevant++
    if (l.status === 'לא ענה') funnel.noAnswer++
    }
    const key = l.trackedSource ? `🔗 ${l.trackedSource.split('/')[0]}` : l.heardBucket || 'לא צוין'
    const a = src.get(key) ?? { total: 0, arrived: 0 }; a.total++; if (arrived) a.arrived++; src.set(key, a)
    const b = br.get(l.branchId) ?? { total: 0, trackable: 0, handled: 0, stuck: 0, arrived: 0 }; b.total++; if (!hist) b.trackable++; if (h) b.handled++; if (s) b.stuck++; if (arrived) b.arrived++; br.set(l.branchId, b)
    const first = hist ? undefined : (l.statusHistory ?? []).find((x) => isHandled(x.status))
    if (first) delays.push(Math.max(0, (first.atMs - l.submittedAtMs) / DAY))
    if (!hist && l.arrivedAtMs && now - l.arrivedAtMs >= MONTH_CHECK_DAYS * DAY) {
      month.due++
      if (l.monthCheck === 'continued') month.continued++
      else if (l.monthCheck === 'stopped') month.stopped++
      else month.unchecked++
    }
  }
  return {
    total: leads.length, trackable, handled, stuck, funnel,
    bySource: [...src].map(([source, v]) => ({ source, ...v })).sort((x, y) => y.total - x.total),
    byBranch: [...br].map(([branchId, v]) => ({ branchId, ...v })).sort((x, y) => y.total - x.total),
    avgDaysToFirstContact: delays.length ? Math.round((delays.reduce((a, b) => a + b, 0) / delays.length) * 10) / 10 : null,
    month,
  }
}
