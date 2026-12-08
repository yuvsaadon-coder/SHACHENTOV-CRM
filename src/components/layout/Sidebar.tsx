import { useState } from 'react'
import { canManageVoting } from '../../lib/votingAccess'
import { NavLink, useNavigate, Link } from 'react-router-dom'
import { useAuth } from '../../context/AuthContext'
import { DOMAIN_LABELS, DOMAINS, type Domain } from '../../types'
import { focusPaths } from '../../lib/roleFocus'

interface NavItem { to: string; label: string; icon: string; adminOnly: boolean; hqOnly?: boolean; votingOnly?: boolean }
interface NavGroup { title: string; items: NavItem[] }

const navGroups: NavGroup[] = [
  {
    title: 'העבודה שלי',
    items: [
      { to: '/tasks', label: 'משימות', icon: '✅', adminOnly: false },
      { to: '/my-tasks', label: 'משימות אישיות', icon: '📌', adminOnly: false },
      { to: '/reports', label: 'דיווחי רכזים', icon: '📈', adminOnly: false },
    ],
  },
  {
    title: 'סניפים ומתנדבים',
    items: [
      { to: '/volunteer-leads', label: 'פניות מתנדבים', icon: '🙋', adminOnly: false },
      { to: '/voting', label: 'סל המזון', icon: '🧺', adminOnly: false, votingOnly: true },
      { to: '/branches', label: 'סניפים', icon: '🏪', adminOnly: false },
      { to: '/admin/branches', label: 'ניהול סניפים וקישורי רכזים', icon: '📋', adminOnly: true },
      { to: '/admin/report-questions', label: 'שאלות לדיווח רכזים', icon: '📝', adminOnly: true },
    ],
  },
  {
    title: 'אנשים וארגון',
    items: [
      { to: '/roles', label: 'איוש תפקידים', icon: '🏢', adminOnly: false },
      { to: '/orgchart', label: 'מבנה ארגוני', icon: '🌳', adminOnly: false },
      { to: '/contacts', label: 'אנשי קשר', icon: '👥', adminOnly: false },
    ],
  },
  {
    title: 'ידע ומסמכים',
    items: [
      { to: '/hq-knowledge', label: 'נהלים, חפיפות ומסמכים', icon: '🗃️', adminOnly: false },
      { to: '/partners-suppliers', label: 'שותפים וספקים', icon: '🤝', adminOnly: false },
      { to: '/knowledge', label: 'מחקר מקצועי', icon: '📚', adminOnly: false },
      { to: '/hq-chat', label: 'שאל את הבוט', icon: '🤖', adminOnly: false },
      { to: '/admin/knowledge', label: 'ניהול מחקר מקצועי', icon: '📖', adminOnly: true },
    ],
  },
  {
    title: 'מערכת',
    items: [
      { to: '/admin/users', label: 'אנשים ומשתמשים', icon: '👤', adminOnly: false, hqOnly: true },
      { to: '/guide', label: 'מדריך למשתמש', icon: '📘', adminOnly: false },
      { to: '/account', label: 'הגדרות חשבון', icon: '⚙️', adminOnly: false },
    ],
  },
]

const FOCUS_TITLE = 'הפריטים שלי'

interface Props {
  onClose?: () => void
  collapsed?: boolean
  onToggleCollapse?: () => void
}

const STORAGE_KEY = 'sidebarCollapsedGroups'

export function Sidebar({ onClose, collapsed = false, onToggleCollapse }: Props) {
  const { appUser, orgRole, access, domain, logOut } = useAuth()
  const navigate = useNavigate()
  const [collapsedGroups, setCollapsedGroups] = useState<Set<string>>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY)
      if (raw) return new Set(JSON.parse(raw) as string[])
      // first visit: someone with a work domain sees "my items" open and the rest folded (one click away)
      return domain && focusPaths(domain).length > 0 && appUser?.role !== 'admin'
        ? new Set([...navGroups.map((g) => g.title), 'תחומים'])
        : new Set()
    } catch {
      return new Set()
    }
  })

  const toggleGroup = (title: string) => {
    setCollapsedGroups((prev) => {
      const next = new Set(prev)
      if (next.has(title)) next.delete(title)
      else next.add(title)
      localStorage.setItem(STORAGE_KEY, JSON.stringify([...next]))
      return next
    })
  }

  const handleLogout = async () => {
    await logOut()
    navigate('/login')
  }

  const isAdmin = appUser?.role === 'admin'
  const isHQ = access === 'hq' || access === 'admin'
  const allowed = (item: NavItem) => {
    if (item.adminOnly && !isAdmin) return false
    if (item.hqOnly && !isHQ) return false
    if (item.votingOnly && !canManageVoting(access, domain)) return false
    return true
  }
  const focus = isAdmin ? [] : focusPaths(domain)
  const focusItems = focus
    .map((to) => navGroups.flatMap((g) => g.items).find((i) => i.to === to))
    .filter((i): i is NavItem => !!i && allowed(i))
  const visibleGroups = [...(focusItems.length > 0 ? [{ title: FOCUS_TITLE, items: focusItems }] : []), ...navGroups]
    .map((group) => ({
      ...group,
      items: group.items.filter((item) => {
        if (item.adminOnly && !isAdmin) return false
        if (item.hqOnly && !isHQ) return false
        // basket survey: system admins and the Jerusalem-branches domain (same rule as the page itself)
        if (item.votingOnly && !canManageVoting(access, domain)) return false
        return true
      }),
    }))
    .filter((group) => group.items.length > 0)

  return (
    <aside className={`${collapsed ? 'w-16' : 'w-64'} bg-brand-navy min-h-screen flex flex-col text-white shrink-0 transition-[width] duration-200`}>
      {/* Logo + close/collapse button */}
      <div className={`p-4 border-b border-white/10 flex items-center gap-3 ${collapsed ? 'justify-center px-2' : ''}`}>
        <Link to="/dashboard" onClick={onClose} className="shrink-0">
          <img src="/logo_shachentov.png" alt="שכן טוב" className="h-10 w-10 object-contain shrink-0 opacity-90 hover:opacity-100 transition-opacity" />
        </Link>
        {!collapsed && (
          <div className="flex-1 min-w-0">
            <div className="font-bold text-sm">שכן טוב</div>
            {appUser?.name && (
              <div className="text-xs text-white/70 truncate mt-0.5">
                {orgRole?.roleName ? `${orgRole.roleName} · ${appUser.name}` : appUser.name}
              </div>
            )}
          </div>
        )}
        {onClose && (
          <button
            onClick={onClose}
            className="p-1.5 rounded hover:bg-white/10 text-white/70 hover:text-white text-xl leading-none"
            aria-label="סגור"
          >
            ×
          </button>
        )}
      </div>

      {onToggleCollapse && (
        <button
          onClick={onToggleCollapse}
          className="hidden md:flex items-center justify-center py-1.5 text-white/50 hover:text-white hover:bg-white/10 border-b border-white/10 text-xs transition-colors"
          aria-label={collapsed ? 'הרחב תפריט' : 'כווץ תפריט'}
          title={collapsed ? 'הרחב תפריט' : 'כווץ תפריט'}
        >
          {collapsed ? '»' : '« כיווץ תפריט'}
        </button>
      )}

      {/* Main nav */}
      <nav className="flex-1 py-4 overflow-y-auto overflow-x-hidden">
        {visibleGroups.map((group) => {
          const isGroupCollapsed = collapsedGroups.has(group.title)
          return (
            <div key={group.title} className="mb-4">
              {!collapsed && (
                <button
                  onClick={() => toggleGroup(group.title)}
                  className="w-full flex items-center justify-between px-4 mb-1.5 text-xs uppercase tracking-wider text-white/40 hover:text-white/70 transition-colors"
                  aria-expanded={!isGroupCollapsed}
                >
                  <span>{group.title}</span>
                  <span className="text-[10px]">{isGroupCollapsed ? '▶' : '▼'}</span>
                </button>
              )}
              {(!isGroupCollapsed || collapsed) && (
                <ul className="space-y-1 px-2">
                  {group.items.map((item) => (
                    <li key={item.to}>
                      <NavLink
                        to={item.to}
                        onClick={onClose}
                        title={collapsed ? item.label : undefined}
                        className={({ isActive }) =>
                          `flex items-center gap-3 px-3 py-2 rounded-lg text-sm transition-colors ${collapsed ? 'justify-center' : ''} ${
                            isActive
                              ? 'bg-brand-teal text-white'
                              : 'text-white/80 hover:bg-white/10'
                          }`
                        }
                      >
                        <span>{item.icon}</span>
                        {!collapsed && <span>{item.label}</span>}
                      </NavLink>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )
        })}

        {/* Domain filter shortcuts */}
        {!collapsed && (
          <div className="mt-6">
            <button
              onClick={() => toggleGroup('תחומים')}
              className="w-full flex items-center justify-between px-4 mb-2 text-xs uppercase tracking-wider text-white/40 hover:text-white/70 transition-colors"
              aria-expanded={!collapsedGroups.has('תחומים')}
            >
              <span>תחומים</span>
              <span className="text-[10px]">{collapsedGroups.has('תחומים') ? '▶' : '▼'}</span>
            </button>
            {!collapsedGroups.has('תחומים') && (
              <ul className="space-y-1 px-4">
                {DOMAINS.map((domain) => (
                  <li key={domain}>
                    <NavLink
                      to={`/tasks?domain=${domain}`}
                      onClick={onClose}
                      className="flex items-center gap-2 px-2 py-1.5 rounded text-xs text-white/70 hover:text-white hover:bg-white/10 transition-colors"
                    >
                      <span className="w-1.5 h-1.5 rounded-full bg-brand-yellow" />
                      {DOMAIN_LABELS[domain as Domain]}
                    </NavLink>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </nav>

      {/* User info + logout */}
      <div className={`p-4 border-t border-white/10 ${collapsed ? 'px-2' : ''}`}>
        {!collapsed && (
          <>
            <div className="text-sm font-medium">{appUser?.name}</div>
            <div className="text-xs text-white/50 mb-3">{appUser?.email}</div>
          </>
        )}
        <button
          onClick={handleLogout}
          title={collapsed ? 'יציאה' : undefined}
          className="w-full text-xs bg-white/10 hover:bg-white/20 rounded px-3 py-1.5 transition-colors"
        >
          {collapsed ? '⏻' : 'יציאה'}
        </button>
      </div>
    </aside>
  )
}
