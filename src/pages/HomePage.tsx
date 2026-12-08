import { useNavigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { Spinner } from '../components/ui/Spinner'
import { useTasks } from '../hooks/useTasks'
import { useLeads } from '../hooks/useLeads'
import { isStuck } from '../lib/leadStats'
import { focusPaths } from '../lib/roleFocus'

interface NavCard {
  to: string
  icon: string
  label: string
  adminOnly?: boolean
}

const NAV_CARDS: NavCard[] = [
  { to: '/volunteer-leads', icon: '🙋', label: 'פניות מתנדבים' },
  { to: '/tasks',         icon: '✅', label: 'משימות'         },
  { to: '/orgchart',      icon: '🌳', label: 'מבנה ארגוני'   },
  { to: '/hq-knowledge',  icon: '🗃️', label: 'נהלים ומסמכים'  },
  { to: '/partners-suppliers', icon: '🤝', label: 'שותפים וספקים' },
  { to: '/guide',         icon: '📘', label: 'מדריך למשתמש'  },
  { to: '/hq-chat',       icon: '🤖', label: 'שאל את הבוט'    },
  { to: '/reports',       icon: '📈', label: 'דיווחי רכזים'   },
  { to: '/branches',      icon: '🏪', label: 'סניפים'         },
  { to: '/roles',         icon: '🏢', label: 'איוש תפקידים'  },
  { to: '/contacts',      icon: '👥', label: 'אנשי קשר'       },
]

function hebrewDate() {
  return new Date().toLocaleDateString('he-IL', {
    weekday: 'long', day: 'numeric', month: 'long', year: 'numeric',
  })
}

export function HomePage() {
  const { appUser, orgRole, logOut, loading, domain } = useAuth()
  const { tasks } = useTasks()
  const { leads } = useLeads()
  const navigate = useNavigate()

  const handleLogout = async () => {
    await logOut()
    navigate('/login')
  }

  if (loading) return <Spinner size="lg" />

  const name = appUser?.name || ''
  const roleName = orgRole?.roleName || ''
  const isAdmin = appUser?.role === 'admin'

  const all = NAV_CARDS.filter((c) => !c.adminOnly || isAdmin)
  const focus = isAdmin ? [] : focusPaths(domain)
  const mine = all.filter((c) => focus.includes(c.to))
  const cards = mine.length > 0 ? mine : all
  const rest = mine.length > 0 ? all.filter((c) => !focus.includes(c.to)) : []

  // "what needs me now": open tasks of my domain that are overdue, and stuck volunteer inquiries
  const now = Date.now()
  const myTasks = domain ? tasks.filter((t) => t.domain === domain) : []
  const overdue = myTasks.filter((t) => t.status !== 'בוצע' && t.endDate && t.endDate.toMillis() < now).length
  const inProgress = myTasks.filter((t) => t.status === 'בעבודה').length
  const stuckLeads = leads.filter((l) => isStuck(l, now)).length
  const nowItems: { to: string; text: string; urgent: boolean }[] = [
    ...(overdue > 0 ? [{ to: '/tasks', text: `${overdue} משימות שעבר מועדן`, urgent: true }] : []),
    ...(inProgress > 0 ? [{ to: '/tasks', text: `${inProgress} משימות בעבודה`, urgent: false }] : []),
    ...(stuckLeads > 0 ? [{ to: '/volunteer-leads', text: `${stuckLeads} פניות מתנדבים תקועות מעל שבוע`, urgent: true }] : []),
  ]

  return (
    <div
      className="min-h-screen flex flex-col"
      dir="rtl"
      style={{ background: 'linear-gradient(160deg, #141348 0%, #0e1035 60%, #0a3a5c 100%)' }}
    >
      {/* Top bar */}
      <div className="flex items-center justify-between px-5 pt-safe pt-5 pb-2">
        <img
          src="/logo_shachentov.png"
          alt="שכן טוב"
          className="h-9 w-9 object-contain opacity-90"
        />
        <button
          onClick={handleLogout}
          className="text-xs text-white/40 hover:text-white/70 transition-colors"
        >
          יציאה
        </button>
      </div>

      {/* Greeting */}
      <div className="px-6 pt-6 pb-8">
        <p className="text-white/50 text-sm mb-1">{hebrewDate()}</p>
        <h1 className="text-3xl font-bold text-white leading-tight">
          שלום{name ? `, ${name}` : ''}
        </h1>
        {roleName && (
          <p className="text-sm mt-1.5 font-medium" style={{ color: '#4DD8DC' }}>
            {roleName}
          </p>
        )}
      </div>

      {/* What needs me now */}
      {nowItems.length > 0 && (
        <div className="px-4 pb-4">
          <h2 className="mb-2 px-1 text-sm font-semibold text-white/70">מה דורש אותך עכשיו</h2>
          <ul className="space-y-2">
            {nowItems.map((n) => (
              <li key={n.text}>
                <button onClick={() => navigate(n.to)} className={`flex min-h-[44px] w-full items-center justify-between rounded-xl border px-4 py-2 text-right text-sm ${n.urgent ? 'border-red-300/40 bg-red-500/15 text-white' : 'border-white/10 bg-white/10 text-white'}`}>
                  <span>{n.urgent ? '⚠ ' : ''}{n.text}</span><span aria-hidden>‹</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Nav cards */}
      <div className="flex-1 px-4 pb-8">
        {mine.length > 0 && <h2 className="mb-2 px-1 text-sm font-semibold text-white/70">הכלים שלך</h2>}
        <div className="grid grid-cols-2 gap-3">
          {cards.map((card) => (
            <button
              key={card.to}
              onClick={() => navigate(card.to)}
              className="bg-white/10 hover:bg-white/20 active:bg-white/25 rounded-2xl p-4 text-right transition-colors flex flex-col gap-2 border border-white/10"
            >
              <span className="text-2xl">{card.icon}</span>
              <span className="text-sm font-medium text-white">{card.label}</span>
            </button>
          ))}
        </div>

        {rest.length > 0 && (
          <details className="mt-4">
            <summary className="min-h-[44px] cursor-pointer px-1 py-2 text-sm text-white/60">כל שאר המערכת ({rest.length})</summary>
            <div className="mt-2 grid grid-cols-2 gap-3">
              {rest.map((card) => (
                <button key={card.to} onClick={() => navigate(card.to)} className="flex flex-col gap-2 rounded-2xl border border-white/10 bg-white/5 p-4 text-right transition-colors hover:bg-white/15">
                  <span className="text-2xl">{card.icon}</span>
                  <span className="text-sm font-medium text-white">{card.label}</span>
                </button>
              ))}
            </div>
          </details>
        )}

        {isAdmin && (
          <button
            onClick={() => navigate('/admin/users')}
            className="mt-3 w-full bg-white/5 hover:bg-white/10 rounded-xl px-4 py-3 text-right text-sm text-white/60 hover:text-white/80 border border-white/10 transition-colors flex items-center gap-3"
          >
            <span>⚙️</span>
            <span>ניהול מערכת</span>
          </button>
        )}
      </div>
    </div>
  )
}
