import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { ArrowRight, Building2, Home as HomeIcon, Castle, TreePine } from 'lucide-react'
import { supabase } from '../lib/supabase'
import PropertyCard from '../components/PropertyCard'
import SearchBar from '../components/SearchBar'
import type { Property } from '../types'

const TYPES = [
  { value: 'apartment', label: 'Apartments', icon: Building2, color: '#3ECF8E' },
  { value: 'house',     label: 'Houses',     icon: HomeIcon,  color: '#E84393' },
  { value: 'villa',     label: 'Villas',     icon: Castle,    color: '#F0B429' },
  { value: 'land',      label: 'Land',       icon: TreePine,  color: '#3D9CF5' },
]

export default function Home() {
  const navigate = useNavigate()
  const [featured, setFeatured] = useState<Property[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    supabase
      .from('properties')
      .select('*, agent:agents(*)')
      .eq('status', 'active')
      .order('created_at', { ascending: false })
      .limit(6)
      .then(({ data }) => {
        setFeatured((data ?? []) as Property[])
        setLoading(false)
      })
  }, [])

  return (
    <div>
      {/* Hero */}
      <section className="relative z-10 bg-white pt-20 pb-28 px-4 border-b border-border">
        {/* Decorative blobs */}
        <div className="absolute top-0 right-0 w-96 h-96 bg-primary/8 rounded-full blur-3xl pointer-events-none" />
        <div className="absolute bottom-0 left-1/4 w-64 h-64 bg-accent/8 rounded-full blur-3xl pointer-events-none" />

        <div className="max-w-3xl mx-auto text-center relative">
          <span className="inline-block bg-primary/10 text-primaryDk text-xs font-bold px-3 py-1 rounded-full mb-6 uppercase tracking-widest">
            Hyderabad's Real Estate Platform
          </span>
          <h1 className="text-4xl md:text-6xl font-black text-body leading-tight mb-6">
            Find Your Dream<br />
            <span className="text-primary">Apartment & Home</span>
          </h1>
          <p className="text-secondary text-lg mb-10 max-w-xl mx-auto">
            Discover apartments, villas, houses and land across India. Buy, lease, or list your property with ease.
          </p>

          {/* Search bar */}
          <div className="max-w-xl mx-auto">
            <SearchBar large />
          </div>
        </div>
      </section>

      <div className="max-w-7xl mx-auto px-4">
        {/* Browse by type */}
        <section className="py-14">
          <div className="flex items-center justify-between mb-8">
            <div>
              <h2 className="text-2xl font-bold text-body">Browse by Type</h2>
              <p className="text-secondary text-sm mt-1">Find the perfect property category</p>
            </div>
            <button onClick={() => navigate('/listings')}
              className="text-primary text-sm font-semibold flex items-center gap-1 hover:gap-2 transition-all">
              See all <ArrowRight size={14} />
            </button>
          </div>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            {TYPES.map(({ value, label, icon: Icon, color }) => (
              <button
                key={value}
                onClick={() => navigate(`/listings?type=${value}`)}
                className="group bg-white hover:bg-surface2 border border-border hover:border-primary/30 rounded-2xl p-6 flex flex-col items-center gap-3 transition-all hover:-translate-y-0.5 hover:shadow-md"
                style={{ boxShadow: '0 2px 12px rgba(136,150,192,0.07)' }}
              >
                <div className="w-14 h-14 rounded-xl flex items-center justify-center transition-transform group-hover:scale-110"
                  style={{ backgroundColor: `${color}18` }}>
                  <Icon size={28} style={{ color }} />
                </div>
                <span className="text-body font-semibold text-sm">{label}</span>
              </button>
            ))}
          </div>
        </section>

        {/* Featured listings */}
        <section className="pb-16">
          <div className="flex items-center justify-between mb-8">
            <div>
              <h2 className="text-2xl font-bold text-body">Featured Listings</h2>
              <p className="text-secondary text-sm mt-1">Handpicked properties just for you</p>
            </div>
            <button onClick={() => navigate('/listings')}
              className="text-primary text-sm font-semibold flex items-center gap-1 hover:gap-2 transition-all">
              View all <ArrowRight size={14} />
            </button>
          </div>

          {loading ? (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {[...Array(6)].map((_, i) => (
                <div key={i} className="bg-white rounded-2xl h-72 animate-pulse border border-border" />
              ))}
            </div>
          ) : featured.length === 0 ? (
            <div className="text-center py-16 text-secondary">No listings yet.</div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {featured.map(p => <PropertyCard key={p.id} property={p} />)}
            </div>
          )}
        </section>

        {/* CTA banner */}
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
      </div>
    </div>
  )
}
