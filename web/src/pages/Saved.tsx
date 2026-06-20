import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Bookmark } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../context/AuthContext'
import PropertyCard from '../components/PropertyCard'
import type { Property } from '../types'

export default function Saved() {
  const { user } = useAuth()
  const navigate = useNavigate()
  const [properties, setProperties] = useState<Property[]>([])
  const [savedIds, setSavedIds] = useState<Set<string>>(new Set())
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    if (!user) { setLoading(false); return }
    supabase
      .from('saved_properties')
      .select('property:properties(*, agent:agents(*))')
      .eq('user_id', user.id)
      .then(({ data }) => {
        const props = (data ?? []).map((r: any) => r.property).filter(Boolean) as Property[]
        setProperties(props)
        setSavedIds(new Set(props.map(p => p.id)))
        setLoading(false)
      })
  }, [user])

  const unsave = async (propertyId: string) => {
    if (!user) return
    await supabase.from('saved_properties').delete().eq('user_id', user.id).eq('property_id', propertyId)
    setProperties(ps => ps.filter(p => p.id !== propertyId))
    setSavedIds(s => { const n = new Set(s); n.delete(propertyId); return n })
  }

  if (!user) {
    return (
      <div className="max-w-2xl mx-auto px-4 py-24 text-center">
        <div className="w-16 h-16 rounded-2xl bg-primary/10 flex items-center justify-center mx-auto mb-4">
          <Bookmark size={32} className="text-primary" />
        </div>
        <h2 className="text-xl font-bold text-body mb-2">Save properties you love</h2>
        <p className="text-secondary mb-6">Sign in to bookmark listings and access them anytime.</p>
        <button onClick={() => navigate('/auth')} className="bg-primary hover:bg-primaryDk text-white px-6 py-2.5 rounded-xl font-semibold transition-colors">Sign In</button>
      </div>
    )
  }

  return (
    <div className="max-w-7xl mx-auto px-4 py-10">
      <h1 className="text-3xl font-bold text-body mb-2">Saved Properties</h1>
      <p className="text-secondary text-sm mb-8">{properties.length} saved</p>

      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {[...Array(3)].map((_, i) => <div key={i} className="bg-white rounded-2xl h-72 animate-pulse border border-border" />)}
        </div>
      ) : properties.length === 0 ? (
        <div className="text-center py-20">
          <div className="w-16 h-16 rounded-2xl bg-primary/10 flex items-center justify-center mx-auto mb-4">
            <Bookmark size={32} className="text-primary" />
          </div>
          <p className="text-body font-semibold mb-1">No saved properties yet</p>
          <p className="text-secondary text-sm mb-6">Bookmark listings while browsing to find them here.</p>
          <button onClick={() => navigate('/listings')} className="text-primary font-semibold">Browse listings →</button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {properties.map(p => (
            <PropertyCard key={p.id} property={p} isSaved={savedIds.has(p.id)} onToggleSave={() => unsave(p.id)} />
          ))}
        </div>
      )}
    </div>
  )
}
