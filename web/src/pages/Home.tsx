import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { ArrowRight, Building, House, Landmark, LayoutGrid, Trees } from 'lucide-react'
import { supabase } from '../lib/supabase'
import PropertyCard from '../components/PropertyCard'
import SearchBar from '../components/SearchBar'
import type { Property } from '../types'

const TYPES = [
  { value: 'all',       label: 'All',        icon: LayoutGrid, color: '#3ECF8E' },
  { value: 'apartment', label: 'Apartments', icon: Building,  color: '#3ECF8E' },
  { value: 'house',     label: 'Houses',     icon: House,     color: '#E84393' },
  { value: 'villa',     label: 'Villas',     icon: Landmark,  color: '#F0B429' },
  { value: 'land',      label: 'Land',       icon: Trees,     color: '#3D9CF5' },
]

export default function Home() {
  const navigate = useNavigate()
  const [featured, setFeatured] = useState<Property[]>([])
  const [loading, setLoading] = useState(true)
  const [activeType, setActiveType] = useState('all')

  useEffect(() => {
    setLoading(true)
    let q = supabase
      .from('properties')
      .select('*')
      .eq('status', 'active')
    if (activeType !== 'all') q = q.eq('type', activeType)
    q.order('created_at', { ascending: false })
      .limit(6)
      .then(({ data }) => {
        setFeatured((data ?? []) as Property[])
        setLoading(false)
      })
  }, [activeType])

  return (
    <div>
      {/* Hero */}
      <section className="relative z-10 bg-white pt-10 pb-12 px-4 border-b border-border">
        {/* Decorative blobs */}
        <div className="absolute top-0 right-0 w-96 h-96 bg-primary/8 rounded-full blur-3xl pointer-events-none" />
        <div className="absolute bottom-0 left-1/4 w-64 h-64 bg-accent/8 rounded-full blur-3xl pointer-events-none" />

        <div className="max-w-3xl mx-auto text-center relative">
          <span className="inline-block bg-primary/10 text-primaryDk text-[11px] font-bold px-3 py-1 rounded-full mb-4 uppercase tracking-widest">
            Hyderabad's Real Estate Platform
          </span>
          <h1 className="text-3xl md:text-4xl font-black text-body leading-tight mb-3">
            Find Your Dream <span className="text-primary">Apartment &amp; Home</span>
          </h1>
          <p className="text-secondary text-sm md:text-base mb-6 max-w-xl mx-auto">
            Discover apartments, villas, houses and land across India. Buy, lease, or list your property with ease.
          </p>

          {/* Search bar */}
          <div className="max-w-xl mx-auto">
            <SearchBar large />
          </div>
        </div>
      </section>

      <div className="max-w-7xl mx-auto px-4">
        {/* Featured listings */}
        <section className="pt-8 pb-14">
          <div className="flex flex-col gap-4 mb-6 lg:flex-row lg:items-center lg:justify-between">
            <div className="shrink-0">
              <h2 className="text-2xl font-bold text-body">Featured Listings</h2>
              <p className="text-secondary text-sm mt-1">Handpicked properties just for you</p>
            </div>

            <div className="flex items-center gap-3 min-w-0">
              {/* Type filter */}
              <div className="flex items-center gap-2 overflow-x-auto no-scrollbar">
                {TYPES.map(({ value, label, icon: Icon, color }) => {
                  const active = activeType === value
                  return (
                    <button
                      key={value}
                      onClick={() => setActiveType(value)}
                      aria-pressed={active}
                      className={`shrink-0 flex items-center gap-1.5 px-3 py-1.5 rounded-full border text-sm font-semibold transition-all ${
                        active
                          ? 'border-transparent'
                          : 'bg-white border-border text-secondary hover:border-primary/30 hover:text-body'
                      }`}
                      style={active ? { backgroundColor: `${color}1F`, color } : undefined}
                    >
                      <Icon size={14} style={active ? undefined : { color }} />
                      {label}
                    </button>
                  )
                })}
              </div>

              <button
                onClick={() => navigate(activeType === 'all' ? '/listings' : `/listings?type=${activeType}`)}
                className="shrink-0 text-primary text-sm font-semibold flex items-center gap-1 hover:gap-2 transition-all">
                View all <ArrowRight size={14} />
              </button>
            </div>
          </div>

          {loading ? (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {[...Array(6)].map((_, i) => (
                <div key={i} className="bg-white rounded-2xl h-72 animate-pulse border border-border" />
              ))}
            </div>
          ) : featured.length === 0 ? (
            <div className="text-center py-16 text-secondary">
              {activeType === 'all'
                ? 'No listings yet.'
                : `No ${TYPES.find(t => t.value === activeType)?.label.toLowerCase()} listed yet.`}
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {featured.map(p => <PropertyCard key={p.id} property={p} />)}
            </div>
          )}
        </section>

        {/* CTA banner — TODO: restore post listing, temporarily disabled
        <section className="mb-16 bg-gradient-to-r from-primary/10 to-accent/5 border border-primary/20 rounded-3xl p-10 flex flex-col md:flex-row items-center justify-between gap-6">
          <div>
            <h3 className="text-2xl font-bold text-body mb-2">Have a property to sell or lease?</h3>
            <p className="text-secondary">List it on XReal and reach thousands of serious buyers.</p>
          </div>
          <button
            onClick={() => navigate('/post-listing')}
            className="bg-primary hover:bg-primaryDk text-white px-8 py-3 rounded-xl font-bold transition-colors shrink-0 shadow-sm"
          >
            Post a Listing
          </button>
        </section>
        */}
      </div>
    </div>
  )
}
