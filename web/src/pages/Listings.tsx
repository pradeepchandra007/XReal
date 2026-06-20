import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { SlidersHorizontal, X } from 'lucide-react'
import SearchBar from '../components/SearchBar'
import { supabase } from '../lib/supabase'
import { useAuth } from '../context/AuthContext'
import PropertyCard from '../components/PropertyCard'
import type { Property } from '../types'

const TYPES = ['apartment', 'house', 'villa', 'land']
const PRICE_RANGES = [
  { label: 'Under ₹25L',   min: 0,          max: 2500000 },
  { label: '₹25L – ₹50L', min: 2500000,     max: 5000000 },
  { label: '₹50L – ₹1Cr', min: 5000000,     max: 10000000 },
  { label: '₹1Cr – ₹3Cr', min: 10000000,    max: 30000000 },
  { label: '₹3Cr+',        min: 30000000,    max: 999999999 },
]

export default function Listings() {
  const { user } = useAuth()
  const [params] = useSearchParams()
  const [properties, setProperties] = useState<Property[]>([])
  const [savedIds, setSavedIds] = useState<Set<string>>(new Set())
  const [loading, setLoading] = useState(true)
  const [showFilters, setShowFilters] = useState(false)

  const [query, setQuery] = useState(params.get('q') ?? '')
  const [selectedType, setSelectedType] = useState(params.get('type') ?? '')
  const [listingType, setListingType] = useState('')
  const [priceRange, setPriceRange] = useState<null | typeof PRICE_RANGES[0]>(null)

  useEffect(() => { load() }, [selectedType, listingType, priceRange])
  useEffect(() => { if (user) loadSaved() }, [user])

  const load = async () => {
    setLoading(true)
    let q = supabase.from('properties').select('*, agent:agents(*)').eq('status', 'active')
    if (selectedType) q = q.eq('type', selectedType)
    if (listingType)  q = q.eq('listing_type', listingType)
    if (priceRange)   q = q.gte('price', priceRange.min).lte('price', priceRange.max)
    const { data } = await q.order('created_at', { ascending: false })
    let result = (data ?? []) as Property[]
    if (query.trim()) {
      const lq = query.toLowerCase()
      result = result.filter(p =>
        p.title.toLowerCase().includes(lq) ||
        p.city.toLowerCase().includes(lq) ||
        p.state.toLowerCase().includes(lq)
      )
    }
    setProperties(result)
    setLoading(false)
  }

  const loadSaved = async () => {
    if (!user) return
    const { data } = await supabase.from('saved_properties').select('property_id').eq('user_id', user.id)
    setSavedIds(new Set((data ?? []).map((r: any) => r.property_id)))
  }

  const toggleSaved = async (propertyId: string) => {
    if (!user) return
    const isSaved = savedIds.has(propertyId)
    if (isSaved) {
      await supabase.from('saved_properties').delete().eq('user_id', user.id).eq('property_id', propertyId)
      setSavedIds(s => { const n = new Set(s); n.delete(propertyId); return n })
    } else {
      await supabase.from('saved_properties').upsert({ user_id: user.id, property_id: propertyId })
      setSavedIds(s => new Set([...s, propertyId]))
    }
  }

  const clearFilters = () => { setSelectedType(''); setListingType(''); setPriceRange(null); setQuery('') }
  const hasFilters = selectedType || listingType || priceRange || query

  return (
    <div className="max-w-7xl mx-auto px-4 py-10">
      <div className="flex items-center justify-between mb-8 gap-4 flex-wrap">
        <div>
          <h1 className="text-3xl font-bold text-body">Properties</h1>
          <p className="text-secondary text-sm mt-1">{loading ? '…' : `${properties.length} listing${properties.length !== 1 ? 's' : ''} found`}</p>
        </div>
        <div className="flex gap-3 flex-1 max-w-lg">
          <div className="flex-1">
            <SearchBar />
          </div>
          <button
            onClick={() => setShowFilters(f => !f)}
            className={`flex items-center gap-2 px-4 h-10 rounded-lg border text-sm font-medium transition-colors shrink-0 ${
              showFilters
                ? 'bg-primary border-primary text-white'
                : 'border-border text-secondary hover:text-body bg-white'
            }`}
          >
            <SlidersHorizontal size={15} />
            Filters
          </button>
        </div>
      </div>

      {/* Filter panel */}
      {showFilters && (
        <div className="bg-white border border-border rounded-2xl p-6 mb-8 grid grid-cols-1 md:grid-cols-3 gap-6 shadow-sm">
          <div>
            <p className="text-xs font-semibold text-secondary uppercase tracking-wider mb-3">Property Type</p>
            <div className="flex flex-wrap gap-2">
              {TYPES.map(t => (
                <button key={t} onClick={() => setSelectedType(selectedType === t ? '' : t)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold capitalize transition-colors border ${
                    selectedType === t ? 'bg-primary border-primary text-white' : 'border-border text-secondary hover:text-body bg-white'
                  }`}>
                  {t}
                </button>
              ))}
            </div>
          </div>
          <div>
            <p className="text-xs font-semibold text-secondary uppercase tracking-wider mb-3">Listing Type</p>
            <div className="flex gap-2">
              {['sale', 'lease'].map(lt => (
                <button key={lt} onClick={() => setListingType(listingType === lt ? '' : lt)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold capitalize transition-colors border ${
                    listingType === lt ? 'bg-primary border-primary text-white' : 'border-border text-secondary hover:text-body bg-white'
                  }`}>
                  For {lt}
                </button>
              ))}
            </div>
          </div>
          <div>
            <p className="text-xs font-semibold text-secondary uppercase tracking-wider mb-3">Price Range</p>
            <div className="flex flex-wrap gap-2">
              {PRICE_RANGES.map(r => (
                <button key={r.label} onClick={() => setPriceRange(priceRange?.label === r.label ? null : r)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors border ${
                    priceRange?.label === r.label ? 'bg-primary border-primary text-white' : 'border-border text-secondary hover:text-body bg-white'
                  }`}>
                  {r.label}
                </button>
              ))}
            </div>
          </div>
          {hasFilters && (
            <div className="md:col-span-3 flex justify-end">
              <button onClick={clearFilters} className="flex items-center gap-1 text-xs text-secondary hover:text-body">
                <X size={12} /> Clear filters
              </button>
            </div>
          )}
        </div>
      )}

      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {[...Array(6)].map((_, i) => <div key={i} className="bg-white rounded-2xl h-72 animate-pulse border border-border" />)}
        </div>
      ) : properties.length === 0 ? (
        <div className="text-center py-24 text-secondary">
          <p className="text-lg mb-2">No properties found</p>
          {hasFilters && <button onClick={clearFilters} className="text-primary text-sm font-medium">Clear filters</button>}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {properties.map(p => (
            <PropertyCard key={p.id} property={p} isSaved={savedIds.has(p.id)} onToggleSave={user ? () => toggleSaved(p.id) : undefined} />
          ))}
        </div>
      )}
    </div>
  )
}
