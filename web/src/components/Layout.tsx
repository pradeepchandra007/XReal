import { Outlet, NavLink, useNavigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { Home, Search, Bookmark, MessageSquare, User, Plus, LogOut, Menu, X, Map } from 'lucide-react'
import { useState } from 'react'

const NAV = [
  { to: '/',          label: 'Home',      icon: Home },
  { to: '/listings',  label: 'Listings',  icon: Search },
  { to: '/map',       label: 'Map',       icon: Map },
  { to: '/saved',     label: 'Saved',     icon: Bookmark },
  { to: '/inquiries', label: 'Inquiries', icon: MessageSquare },
]

export default function Layout() {
  const { user, signOut } = useAuth()
  const navigate = useNavigate()
  const [mobileOpen, setMobileOpen] = useState(false)

  return (
    <div className="min-h-screen bg-bg flex flex-col">
      {/* Navbar */}
      <header className="sticky top-0 z-40 bg-white border-b border-border shadow-sm">
        <div className="max-w-7xl mx-auto px-4 h-16 flex items-center gap-6">
          {/* Logo */}
          <NavLink to="/" className="flex items-center gap-2 mr-4">
            <div className="w-8 h-8 rounded-lg bg-primary flex items-center justify-center">
              <span className="text-white font-black text-sm">X</span>
            </div>
            <span className="font-bold text-body text-lg tracking-tight">XReal</span>
          </NavLink>

          {/* Desktop nav */}
          <nav className="hidden md:flex items-center gap-1 flex-1">
            {NAV.map(({ to, label, icon: Icon }) => (
              <NavLink
                key={to}
                to={to}
                end={to === '/'}
                className={({ isActive }) =>
                  `flex items-center gap-2 px-3 py-2 rounded-lg text-sm font-medium transition-colors ${
                    isActive
                      ? 'bg-primary/10 text-primaryDk'
                      : 'text-secondary hover:text-body hover:bg-gray-50'
                  }`
                }
              >
                <Icon size={16} />
                {label}
              </NavLink>
            ))}
          </nav>

          {/* Right actions */}
          <div className="hidden md:flex items-center gap-3 ml-auto">
            {/* TODO: restore post listing — temporarily disabled
            <button
              onClick={() => navigate('/post-listing')}
              className="flex items-center gap-2 bg-primary hover:bg-primaryDk text-white px-4 py-2 rounded-lg text-sm font-semibold transition-colors"
            >
              <Plus size={15} />
              Post Listing
            </button>
            */}
            {user ? (
              <div className="flex items-center gap-2">
                <button
                  onClick={() => navigate('/profile')}
                  className="flex items-center gap-2 px-3 py-2 rounded-lg text-sm text-secondary hover:text-body hover:bg-gray-50 transition-colors"
                >
                  {user.user_metadata?.avatar_url ? (
                    <img src={user.user_metadata.avatar_url} className="w-6 h-6 rounded-full" alt="" />
                  ) : (
                    <div className="w-6 h-6 rounded-full bg-primary flex items-center justify-center text-white text-xs font-bold">
                      {(user.user_metadata?.name || user.email || 'U')[0].toUpperCase()}
                    </div>
                  )}
                  <span>{user.user_metadata?.name?.split(' ')[0] || 'Profile'}</span>
                </button>
                <button
                  onClick={signOut}
                  className="p-2 rounded-lg text-secondary hover:text-body hover:bg-gray-50 transition-colors"
                  title="Sign out"
                >
                  <LogOut size={16} />
                </button>
              </div>
            ) : (
              <button
                onClick={() => navigate('/auth')}
                className="flex items-center gap-2 px-3 py-2 rounded-lg text-sm text-secondary hover:text-body hover:bg-gray-50 transition-colors"
              >
                <User size={16} />
                Sign In
              </button>
            )}
          </div>

          {/* Mobile hamburger */}
          <button
            className="md:hidden ml-auto p-2 text-secondary hover:text-body"
            onClick={() => setMobileOpen(o => !o)}
          >
            {mobileOpen ? <X size={22} /> : <Menu size={22} />}
          </button>
        </div>

        {/* Mobile menu */}
        {mobileOpen && (
          <div className="md:hidden border-t border-border bg-white px-4 py-3 flex flex-col gap-1">
            {NAV.map(({ to, label, icon: Icon }) => (
              <NavLink
                key={to}
                to={to}
                end={to === '/'}
                onClick={() => setMobileOpen(false)}
                className={({ isActive }) =>
                  `flex items-center gap-3 px-3 py-3 rounded-lg text-sm font-medium transition-colors ${
                    isActive ? 'bg-primary/10 text-primaryDk' : 'text-secondary hover:text-body'
                  }`
                }
              >
                <Icon size={18} />
                {label}
              </NavLink>
            ))}
            <div className="border-t border-border mt-2 pt-2 flex flex-col gap-1">
              {/* TODO: restore post listing — temporarily disabled
              <button
                onClick={() => { navigate('/post-listing'); setMobileOpen(false) }}
                className="flex items-center gap-3 px-3 py-3 rounded-lg text-sm font-semibold bg-primary text-white"
              >
                <Plus size={18} />
                Post Listing
              </button>
              */}
              {user ? (
                <>
                  <button onClick={() => { navigate('/profile'); setMobileOpen(false) }}
                    className="flex items-center gap-3 px-3 py-3 rounded-lg text-sm text-secondary hover:text-body">
                    <User size={18} /> Profile
                  </button>
                  <button onClick={() => { signOut(); setMobileOpen(false) }}
                    className="flex items-center gap-3 px-3 py-3 rounded-lg text-sm text-red-500">
                    <LogOut size={18} /> Sign Out
                  </button>
                </>
              ) : (
                <button onClick={() => { navigate('/auth'); setMobileOpen(false) }}
                  className="flex items-center gap-3 px-3 py-3 rounded-lg text-sm text-secondary hover:text-body">
                  <User size={18} /> Sign In
                </button>
              )}
            </div>
          </div>
        )}
      </header>

      {/* Page content */}
      <main className="flex-1">
        <Outlet />
      </main>

      {/* Footer */}
      <footer className="border-t border-border bg-white mt-16">
        <div className="max-w-7xl mx-auto px-4 py-8 flex flex-col md:flex-row items-center justify-between gap-4 text-sm text-secondary">
          <div className="flex items-center gap-2">
            <div className="w-6 h-6 rounded bg-primary flex items-center justify-center">
              <span className="text-white font-black text-xs">X</span>
            </div>
            <span className="font-semibold text-body">XReal</span>
            <span className="hidden md:inline">— Find Your Dream Apartment & Home</span>
          </div>
          <div className="flex items-center gap-5 flex-wrap justify-center">
            <NavLink to="/pricing" className="hover:text-primary transition-colors">Pricing</NavLink>
            <NavLink to="/contact" className="hover:text-primary transition-colors">Contact</NavLink>
            <NavLink to="/terms" className="hover:text-primary transition-colors">Terms & Conditions</NavLink>
            <NavLink to="/refund-policy" className="hover:text-primary transition-colors">Refund Policy</NavLink>
          </div>
          <span>© {new Date().getFullYear()} XReal. All rights reserved.</span>
        </div>
      </footer>
    </div>
  )
}
