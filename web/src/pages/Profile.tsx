import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { LogOut, Bookmark, MessageSquare, Plus, Home, HeadphonesIcon, MapPin, Check, type LucideIcon } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { supabase } from '../lib/supabase'

export default function Profile() {
  const { user, signOut } = useAuth()
  const navigate = useNavigate()
  const [city, setCity] = useState('')
  const [savingCity, setSavingCity] = useState(false)
  const [citySaved, setCitySaved] = useState(false)

  useEffect(() => {
    if (!user) return
    supabase.from('profiles').select('city').eq('id', user.id).maybeSingle()
      .then(({ data }) => { if (data?.city) setCity(data.city) })
  }, [user])

  if (!user) { navigate('/auth'); return null }

  const name = user.user_metadata?.name ?? user.email ?? 'User'
  const avatar = user.user_metadata?.avatar_url
  const initial = name[0].toUpperCase()

  const saveCity = async () => {
    setSavingCity(true)
    const { error } = await supabase.from('profiles').update({ city: city.trim() || null }).eq('id', user.id)
    setSavingCity(false)
    if (!error) { setCitySaved(true); setTimeout(() => setCitySaved(false), 1500) }
  }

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

      <div className="bg-white border border-border rounded-2xl p-5 mb-4 shadow-sm">
        <label className="text-sm font-medium text-body mb-1.5 flex items-center gap-1.5">
          <MapPin size={14} className="text-primary" /> Your City
        </label>
        <p className="text-xs text-muted mb-2.5">Helps us show listings near you when you haven't saved or viewed any yet.</p>
        <div className="flex gap-2">
          <input
            value={city}
            onChange={e => setCity(e.target.value)}
            placeholder="e.g. Hyderabad"
            className="flex-1 px-3 py-2 rounded-xl border border-border bg-white text-body text-sm focus:outline-none focus:border-primary transition-colors"
          />
          <button
            onClick={saveCity}
            disabled={savingCity}
            className="px-4 rounded-xl bg-primary hover:bg-primaryDk text-white text-sm font-semibold transition-colors disabled:opacity-60 flex items-center gap-1.5"
          >
            {citySaved ? <Check size={15} /> : null}
            {citySaved ? 'Saved' : savingCity ? 'Saving…' : 'Save'}
          </button>
        </div>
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
