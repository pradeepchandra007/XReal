import { useNavigate } from 'react-router-dom'
import { LogOut, Bookmark, MessageSquare, Plus, Home, HeadphonesIcon, type LucideIcon } from 'lucide-react'
import { useAuth } from '../context/AuthContext'

export default function Profile() {
  const { user, signOut } = useAuth()
  const navigate = useNavigate()

  if (!user) { navigate('/auth'); return null }

  const name = user.user_metadata?.name ?? user.email ?? 'User'
  const avatar = user.user_metadata?.avatar_url
  const initial = name[0].toUpperCase()

  return (
    <div className="max-w-lg mx-auto px-4 py-10">
      <div className="bg-white border border-border rounded-3xl p-8 text-center mb-6 shadow-sm">
        {avatar ? (
          <img src={avatar} alt="" className="w-20 h-20 rounded-full mx-auto mb-4 ring-4 ring-primary/20" />
        ) : (
          <div className="w-20 h-20 rounded-full bg-primary mx-auto mb-4 flex items-center justify-center text-3xl font-black text-white">
            {initial}
          </div>
        )}
        <h1 className="text-xl font-bold text-body">{name}</h1>
        <p className="text-secondary text-sm mt-1">{user.email}</p>
      </div>

      <div className="bg-white border border-border rounded-2xl overflow-hidden mb-4 shadow-sm">
        {([
          // TODO: restore post listing — temporarily disabled
          // { icon: Plus,          label: 'Post a Listing',   to: '/post-listing', highlight: true },
          { icon: Home,             label: 'My Listings',      to: '/my-listings' },
          { icon: Bookmark,         label: 'Saved Properties', to: '/saved' },
          { icon: MessageSquare,    label: 'My Inquiries',     to: '/inquiries' },
          { icon: HeadphonesIcon,   label: 'Support',          to: '/contact' },
        ] as { icon: LucideIcon; label: string; to: string; highlight?: boolean }[]).map(({ icon: Icon, label, to, highlight }, i, arr) => (
          <button key={to} onClick={() => navigate(to)}
            className={`w-full flex items-center gap-4 px-5 py-4 text-left transition-colors hover:bg-surface2 ${i < arr.length - 1 ? 'border-b border-border' : ''}`}>
            <div className={`w-9 h-9 rounded-xl flex items-center justify-center ${highlight ? 'bg-primary' : 'bg-primary/10'}`}>
              <Icon size={18} className={highlight ? 'text-white' : 'text-primary'} />
            </div>
            <span className="font-medium text-sm text-body">{label}</span>
          </button>
        ))}
      </div>

      <button
        onClick={() => { signOut(); navigate('/') }}
        className="w-full flex items-center justify-center gap-2 text-red-500 hover:text-red-600 bg-red-50 hover:bg-red-100 border border-red-100 rounded-2xl py-3.5 font-semibold text-sm transition-colors"
      >
        <LogOut size={16} /> Sign Out
      </button>
    </div>
  )
}
