import type { Domain } from '../types'

/**
 * What each work domain needs first. Everything stays reachable; this only decides what is shown up front
 * (the top group of the menu and the first cards of the home page). Easy to adjust: edit the lists.
 */
export const FOCUS_BY_DOMAIN: Partial<Record<Domain, string[]>> = {
  JLM: ['/tasks', '/volunteer-leads', '/voting', '/branches', '/reports'],
  SUP: ['/tasks', '/partners-suppliers', '/voting', '/contacts'],
  FIN: ['/tasks', '/hq-knowledge', '/partners-suppliers'],
  DON: ['/tasks', '/partners-suppliers', '/contacts', '/hq-knowledge'],
  DES: ['/tasks', '/hq-knowledge', '/knowledge'],
  PUB: ['/tasks', '/knowledge', '/hq-knowledge', '/contacts'],
  VOL: ['/tasks', '/volunteer-leads', '/branches', '/contacts'],
}
/** Always handy, whatever the role. */
export const ALWAYS_FOCUS = ['/hq-chat']

export function focusPaths(domain: Domain | null | undefined): string[] {
  const list = domain ? FOCUS_BY_DOMAIN[domain] : undefined
  return list ? [...list, ...ALWAYS_FOCUS] : []
}
