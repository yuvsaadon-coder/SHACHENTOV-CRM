import { useAuth } from '../../context/AuthContext'
import { useAllBranches } from '../../hooks/useBranch'
import { useLeads } from '../../hooks/useLeads'
import { LeadList } from '../../components/leads/LeadList'
import { computeStats } from '../../lib/leadStats'

/** A coordinator's volunteer inquiries (only their own branches), with follow-up. */
export function PortalLeads() {
  const { appUser } = useAuth()
  const ids = appUser?.branchIds ?? []
  const { leads, loading, error } = useLeads(ids)
  const { branches } = useAllBranches()
  const names = new Map(branches.map((b) => [b.id, b.name]))
  const s = computeStats(leads, 90)
  return (
    <div className="space-y-4" dir="rtl">
      <div>
        <h1 className="text-xl font-bold text-[#141348]">פניות מתנדבים</h1>
        <p className="text-sm text-gray-500">מי מילא את טופס ההצטרפות של הסניף. סמנו מה בוצע, והמטה רואה את ההתקדמות.</p>
      </div>
      {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800">{error}</p>}
      {loading ? <p className="text-gray-500">טוען…</p> : (
        <>
          <div className="grid grid-cols-3 gap-2 text-center">
            <div className="rounded-xl bg-white p-3 shadow-sm"><div className="text-2xl font-bold">{s.total}</div><div className="text-xs text-gray-500">פניות ב-3 חודשים</div></div>
            <div className="rounded-xl bg-white p-3 shadow-sm"><div className="text-2xl font-bold">{s.handled}</div><div className="text-xs text-gray-500">טופלו</div></div>
            <div className="rounded-xl bg-white p-3 shadow-sm"><div className={`text-2xl font-bold ${s.stuck ? 'text-red-700' : ''}`}>{s.stuck}</div><div className="text-xs text-gray-500">תקועות</div></div>
          </div>
          <LeadList leads={leads} branchNames={names} showBranch={ids.length > 1} />
        </>
      )}
    </div>
  )
}
