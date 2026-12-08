export const CHANNELS = [
  { key: 'facebook', label: 'פייסבוק', medium: 'social' },
  { key: 'instagram', label: 'אינסטגרם', medium: 'social' },
  { key: 'whatsapp', label: 'וואטסאפ / קבוצה', medium: 'messaging' },
  { key: 'newsletter', label: 'ניוזלטר / אימייל', medium: 'email' },
  { key: 'website', label: 'האתר של העמותה', medium: 'referral' },
  { key: 'event', label: 'אירוע / דוכן / פלייר (QR)', medium: 'offline' },
  { key: 'press', label: 'כתבה / עיתון', medium: 'press' },
  { key: 'other', label: 'אחר', medium: 'other' },
] as const

const slug = (s: string) => s.trim().toLowerCase().replace(/\s+/g, '-').replace(/[^\p{L}\p{N}_-]/gu, '')

/**
 * A link that says where the visitor came from: utm_* tags (Google Analytics reads them on any page),
 * and, for a Google Form, the "source" question pre-filled (so the answer lands in the response sheet).
 */
export function buildTrackedLink(opts: { url: string; channel: string; campaign?: string; formEntryId?: string }): string {
  const ch = CHANNELS.find((c) => c.key === opts.channel) ?? CHANNELS[CHANNELS.length - 1]
  let u: URL
  try { u = new URL(opts.url.trim()) } catch { return '' }
  u.searchParams.set('utm_source', ch.key)
  u.searchParams.set('utm_medium', ch.medium)
  const camp = slug(opts.campaign ?? '')
  if (camp) u.searchParams.set('utm_campaign', camp)
  if (opts.formEntryId && /^\d+$/.test(opts.formEntryId.trim())) {
    u.searchParams.set('usp', 'pp_url')
    u.searchParams.set(`entry.${opts.formEntryId.trim()}`, camp ? `${ch.key}/${camp}` : ch.key)
  }
  return u.toString()
}
