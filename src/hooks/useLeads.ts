import { useCallback, useEffect, useState } from 'react'
import { collection, onSnapshot, query, where, type Query } from 'firebase/firestore'
import { db } from '../lib/firebase'
import { useAuth } from '../context/AuthContext'

export interface Lead {
  id: string
  branchId: string
  sourceLabel?: string
  submittedAtMs: number
  name: string
  phone: string
  email?: string
  interests?: string
  hasCar?: string
  heard?: string
  heardBucket?: string
  trackedSource?: string
  sheetNote?: string
  status: string
  handled: boolean
  note: string
  statusHistory?: { status: string; atMs: number; by?: string; note?: string | null }[]
  arrivedAtMs?: number | null
  monthCheck?: 'continued' | 'stopped' | null
  updatedAtMs?: number
  updatedBy?: string
  historical?: boolean
}

/** HQ: all inquiries. Coordinator: pass their branch ids (Firestore allows at most 30 in one query). */
export function useLeads(branchIds?: string[]) {
  const [leads, setLeads] = useState<Lead[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const key = branchIds?.join(',')

  useEffect(() => {
    if (branchIds && branchIds.length === 0) { setLeads([]); setLoading(false); return }
    const base = collection(db, 'volunteer_leads')
    const q: Query = branchIds ? query(base, where('branchId', 'in', branchIds.slice(0, 30))) : base
    return onSnapshot(
      q,
      (snap) => { setLeads(snap.docs.map((d) => ({ id: d.id, ...d.data() } as Lead)).sort((a, b) => b.submittedAtMs - a.submittedAtMs)); setLoading(false); setError('') },
      (e) => { console.error('leads', e); setError('לא ניתן לטעון את הפניות.'); setLoading(false) },
    )
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])

  return { leads, loading, error }
}

async function post<T>(fn: string, token: string | undefined, body: object): Promise<{ ok: boolean; data: T & { error?: string } }> {
  try {
    const res = await fetch(`/.netlify/functions/${fn}`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token ?? ''}` }, body: JSON.stringify(body) })
    return { ok: res.ok, data: (await res.json().catch(() => ({}))) as T & { error?: string } }
  } catch { return { ok: false, data: { error: 'שגיאת רשת — נסה שוב.' } as T & { error?: string } } }
}

export function useLeadActions() {
  const { firebaseUser } = useAuth()
  const [busy, setBusy] = useState(false)
  const token = useCallback(() => firebaseUser?.getIdToken(), [firebaseUser])

  const update = async (id: string, fields: { status?: string; note?: string; monthCheck?: 'continued' | 'stopped' | null }) => {
    setBusy(true)
    try { const r = await post<{ sheet?: string }>('leads-update', await token(), { id, ...fields }); return { ok: r.ok, error: r.data.error, sheet: r.data.sheet } }
    finally { setBusy(false) }
  }
  const insights = async (days: number) => {
    setBusy(true)
    try { const r = await post<{ text?: string; truncated?: boolean }>('leads-insights', await token(), { days }); return { ok: r.ok, error: r.data.error, text: r.data.text, truncated: r.data.truncated } }
    finally { setBusy(false) }
  }
  const syncNow = async (days?: number) => {
    setBusy(true)
    try { const r = await post<{ results?: { source: string; ok: boolean; added: number; written: number; error?: string }[] }>('leads-sync-run', await token(), { days }); return { ok: r.ok, error: r.data.error, results: r.data.results ?? [] } }
    finally { setBusy(false) }
  }
  const siteStats = async (days: number) => {
    setBusy(true)
    try {
      const r = await post<SiteStats>('site-analytics', await token(), { days })
      return { ok: r.ok, error: r.data.error, data: r.ok ? (r.data as SiteStats) : undefined }
    } finally { setBusy(false) }
  }
  return { update, insights, syncNow, siteStats, busy }
}

export interface SiteStats {
  days: number
  sources: { source: string; sessions: number; users: number }[]
  donationPage: { source: string; views: number }[]
  outbound: { domain: string; source: string; clicks: number }[]
}
