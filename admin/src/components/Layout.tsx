import { Outlet, NavLink, useLocation } from 'react-router-dom'
import { LayoutDashboard, Building2, UserCheck, Users, MessageSquare, LogOut, ChevronRight, CreditCard, UserCircle2, Mail } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { useEffect, useState } from 'react'
import { useAuth } from '../context/AuthContext'

const NAV = [
  { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard, adminOnly: false, agentHidden: true },
  { to: '/properties', label: 'Properties', icon: Building2, adminOnly: false, agentHidden: false },
  { to: '/employees', label: 'Employees', icon: UserCheck, adminOnly: true, agentHidden: true },
  { to: '/agents', label: 'Agents', icon: UserCircle2, adminOnly: true, agentHidden: true },
  { to: '/users', label: 'Users', icon: Users, adminOnly: false, agentHidden: true },
  { to: '/inquiries', label: 'Inquiries', icon: MessageSquare, adminOnly: false, agentHidden: true },
  { to: '/messages', label: 'Contact Messages', icon: Mail, adminOnly: true, agentHidden: true },
  { to: '/plans', label: 'Plans', icon: CreditCard, adminOnly: true, agentHidden: true },
]

export default function Layout() {
  const location = useLocation()
  const [user, setUser] = useState<any>(null)
  const { role } = useAuth()

  useEffect(() => {
    supabase.auth.getUser().then(({ data }) => setUser(data.user))
  }, [])

  const visibleNav = NAV.filter(n => {
    if (role === 'agent' || role === 'employee') return !n.agentHidden
    if (n.adminOnly) return role === 'admin'
    return true
  })

  const current = NAV.find(n => location.pathname.startsWith(n.to))

  return (
    <div className="flex h-screen bg-white" style={{ fontFamily: "'Inter', system-ui, sans-serif" }}>

      {/* Sidebar */}
      <aside className="w-[220px] bg-white border-r border-gray-200 flex flex-col flex-shrink-0">

        {/* Logo */}
        <div className="px-4 py-4 border-b border-gray-200">
          <div className="flex items-center gap-2.5">
            <div className="w-7 h-7 rounded-md bg-[#3ECF8E] flex items-center justify-center flex-shrink-0">
              <span className="text-white font-black text-[10px]">XR</span>
            </div>
            <div>
              <p className="text-gray-900 font-semibold text-sm leading-none">XReal</p>
              <p className="text-gray-400 text-[10px] mt-0.5">Admin Portal</p>
            </div>
          </div>
        </div>

        {/* Nav */}
        <nav className="flex-1 px-3 py-3 space-y-0.5 overflow-y-auto">
          <p className="text-gray-400 text-[10px] font-semibold uppercase tracking-widest px-2 mb-2 mt-1">Platform</p>
          {visibleNav.map(({ to, label, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              className={({ isActive }) =>
                `flex items-center gap-2.5 px-2.5 py-2 rounded-md text-sm font-medium transition-all ${
                  isActive
                    ? 'bg-[#3ECF8E]/10 text-[#3ECF8E]'
                    : 'text-gray-500 hover:bg-gray-50 hover:text-gray-900'
                }`
              }
            >
              {({ isActive }) => (
                <>
                  <Icon size={15} className={isActive ? 'text-[#3ECF8E]' : 'text-gray-400'} />
                  {label}
                </>
              )}
            </NavLink>
          ))}
        </nav>

        {/* Footer */}
        <div className="px-3 py-3 border-t border-gray-200 space-y-0.5">
          <div className="flex items-center gap-2.5 px-2.5 py-2">
            <div className="w-6 h-6 rounded-full bg-gray-100 border border-gray-200 flex items-center justify-center flex-shrink-0">
              <span className="text-gray-600 text-[10px] font-bold">{(user?.email ?? 'A')[0].toUpperCase()}</span>
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-gray-700 text-xs font-medium truncate">{user?.email ?? 'Admin'}</p>
              <p className="text-gray-400 text-[10px] capitalize">
                {role === 'admin' ? 'Administrator' : role === 'agent' ? 'Agent' : role === 'employee' ? 'Employee' : 'User'}
              </p>
            </div>
          </div>
          <button
            onClick={() => supabase.auth.signOut()}
            className="flex items-center gap-2.5 px-2.5 py-2 rounded-md text-xs text-gray-400 hover:bg-gray-50 hover:text-gray-700 w-full transition-colors"
          >
            <LogOut size={13} />
            Sign out
          </button>
        </div>
      </aside>

      {/* Main */}
      <div className="flex-1 flex flex-col overflow-hidden">

        {/* Breadcrumb bar */}
        <header className="h-12 bg-white border-b border-gray-200 flex items-center px-6 gap-1.5 flex-shrink-0">
          <span className="text-gray-400 text-xs">XReal</span>
          <ChevronRight size={11} className="text-gray-300" />
          <span className="text-gray-700 text-xs font-medium">{current?.label ?? 'Dashboard'}</span>
        </header>

        <main className="flex-1 overflow-auto bg-white">
          <Outlet />
        </main>
      </div>
    </div>
  )
}
