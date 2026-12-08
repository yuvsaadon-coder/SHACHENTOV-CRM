/** Stages of a volunteer inquiry (a "lead") from a branch's sign-up form. Shared by the screens and the tests. */
export const LEAD_STATUSES = ['חדש', 'הועבר לרכז', 'נוצר קשר', 'לא ענה', 'שובץ', 'הגיע', 'לא רלוונטי'] as const
export type LeadStatus = (typeof LEAD_STATUSES)[number]

export const DEFAULT_LEAD_STATUS: LeadStatus = 'הועבר לרכז'
export const DEFAULT_LEAD_NOTE = 'הועבר להמשך טיפול רכזים'

/** "Treated" = somebody actually did something with it, beyond passing it on. */
export const isHandled = (s: string | undefined | null) => !!s && s !== 'חדש' && s !== 'הועבר לרכז'

/** Days after the first arrival at which we ask whether the person kept coming. */
export const MONTH_CHECK_DAYS = 30
/** A lead that stayed "passed to coordinator" this long is flagged as stuck. */
export const STUCK_DAYS = 7

export type MonthCheck = 'continued' | 'stopped'
export const MONTH_CHECK_LABEL: Record<MonthCheck, string> = { continued: 'המשיך להגיע', stopped: 'הפסיק להגיע' }
