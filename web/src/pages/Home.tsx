import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ArrowRight, Briefcase, Building, House, Landmark, LayoutGrid, Map as MapIcon, Phone, Sparkles, Trees } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../context/AuthContext'
import PropertyCard from '../components/PropertyCard'
import SearchBar from '../components/SearchBar'
import type { Property } from '../types'

// Most frequent non-empty value in a list — used to infer a preferred
// city/type from a user's saved + recently viewed properties.
function mostCommon(values: (string | undefined | null)[]): string | null {
  const counts = new Map<string, number>()
  for (const v of values) {
    if (!v) continue
    counts.set(v, (counts.get(v) ?? 0) + 1)
  }
  let best: string | null = null
  let bestCount = 0
  for (const [v, c] of counts) {
    if (c > bestCount) { best = v; bestCount = c }
  }
  return best
}

const TYPES = [
  { value: 'all',       label: 'All',        icon: LayoutGrid, color: '#3ECF8E' },
  { value: 'apartment', label: 'Apartments', icon: Building,  color: '#3ECF8E' },
  { value: 'house',     label: 'Houses',     icon: House,     color: '#E84393' },
  { value: 'orr_plot',  label: 'Plots around ORR', icon: MapIcon, color: '#7C5CFF' },
  { value: 'villa',     label: 'Villas',     icon: Landmark,  color: '#F0B429' },
  { value: 'land',      label: 'Land',       icon: Trees,     color: '#3D9CF5' },
  { value: 'commercial', label: 'Commercial', icon: Briefcase, color: '#8B5CF6' },
]

/** Ask AI in the hero — temporarily off; the AI Search tab is still live. */
const SHOW_ASK_AI = false

export default function Home() {
  const navigate = useNavigate()
  const { user } = useAuth()
  const [featured, setFeatured] = useState<Property[]>([])
  const [loading, setLoading] = useState(true)
  const [activeType, setActiveType] = useState('all')
  const [personalized, setPersonalized] = useState(false)
  const [aiQuery, setAiQuery] = useState('')
  const [listingType, setListingType] = useState<'sale' | 'lease'>('sale')

  useEffect(() => {
    let cancelled = false

    async function load() {
      setLoading(true)

      let cityFilter: string | null = null
      let typeFilter: string | null = null

      if (user) {
        // Tier 1: infer from saved + recently viewed properties
        const [{ data: saved }, { data: viewed }] = await Promise.all([
          supabase.from('saved_properties').select('property:properties(city,type)').eq('user_id', user.id),
          supabase.from('property_views').select('property:properties(city,type)').eq('user_id', user.id)
            .order('viewed_at', { ascending: false }).limit(15),
        ])
        const history = [...(saved ?? []), ...(viewed ?? [])]
          .map((r: any) => r.property).filter(Boolean)

        if (history.length > 0) {
          cityFilter = mostCommon(history.map((p: any) => p.city))
          typeFilter = mostCommon(history.map((p: any) => p.type))
        } else {
          // Tier 2: fall back to the user's saved home city
          const { data: profile } = await supabase.from('profiles').select('city').eq('id', user.id).maybeSingle()
          if (profile?.city) cityFilter = profile.city
        }
      }

      // A manually chosen type tab is a hard filter — never relaxed. Only the
      // *inferred* preferences get loosened to fill the grid.
      const manualType = activeType !== 'all' ? activeType : null
      const inferredType = manualType ? null : typeFilter

      const fetchWith = async (
        city: string | null, type: string | null, exclude: string[], limit: number, featuredOnly = false,
      ) => {
        if (limit <= 0) return [] as Property[]
        let q = supabase.from('properties').select('*').eq('status', 'active')
        if (featuredOnly) q = q.eq('featured', true)
        if (type) q = q.eq('type', type)
        if (city) q = q.eq('city', city)
        if (exclude.length) q = q.not('id', 'in', `(${exclude.join(',')})`)
        const { data } = await q
          // Boosted listings first, newest within the same priority
          .order('priority', { ascending: false })
          .order('created_at', { ascending: false })
          .limit(limit)
        return (data ?? []) as Property[]
      }

      const results: Property[] = []
      const seen = new Set<string>()
      const add = (batch: Property[]) => {
        for (const p of batch) {
          if (seen.has(p.id) || results.length >= 6) continue
          seen.add(p.id)
          results.push(p)
        }
      }

      // A blend rather than a waterfall: a couple matched to this user's
      // history, a couple from the curated `featured` pool, a couple of the
      // newest. Any bucket that under-delivers is made up by the backfill
      // below, so the grid always reaches six.
      const personalizedBatch = await fetchWith(cityFilter, manualType ?? inferredType, [], 2)
      add(personalizedBatch)
      add(await fetchWith(null, manualType, [...seen], 2, true))   // curated
      add(await fetchWith(null, manualType, [...seen], 2))         // newest

      // Backfill, narrowest to broadest, if any bucket came up short
      for (const [city, type] of [
        [cityFilter, manualType ?? inferredType],
        [cityFilter, manualType],
        [null, manualType],
      ] as Array<[string | null, string | null]>) {
        if (results.length >= 6) break
        add(await fetchWith(city, type, [...seen], 6 - results.length))
      }

      const firstAttemptHits = personalizedBatch.length

      if (!cancelled) {
        setFeatured(results)
        // Only claim it's personalized if the narrowest query actually matched —
        // otherwise this is just the newest listings wearing a nicer label.
        setPersonalized(!!(cityFilter || inferredType) && firstAttemptHits > 0)
        setLoading(false)
      }
    }

    load()
    return () => { cancelled = true }
  }, [activeType, user])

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
          <h1 className="text-3xl md:text-4xl font-black text-body leading-tight mb-6">
            Find Your <span className="text-primary">Place</span>
          </h1>

          {/* Search card — natural-language ask on top, classic filters below,
              so neither audience has to learn the other's way of searching. */}
          <div className="text-left">
            {/* Ask AI — flip SHOW_ASK_AI to bring it back */}
            {SHOW_ASK_AI && (
              <>
              {/* Ask AI */}
              <form
                onSubmit={e => {
                  e.preventDefault()
                  navigate(aiQuery.trim() ? `/assistant?q=${encodeURIComponent(aiQuery.trim())}` : '/assistant')
                }}
                className="flex items-center gap-2 bg-white border-[1.5px] border-border rounded-full pl-5 pr-2 py-1.5 focus-within:border-primary transition-colors"
              >
                <input
                  value={aiQuery}
                  onChange={e => setAiQuery(e.target.value)}
                  placeholder="Try asking for '3 BHK in Kokapet under ₹2Cr'"
                  className="flex-1 !border-0 !bg-transparent !px-0 !py-1.5 text-sm md:text-base focus:!border-0"
                  autoComplete="off"
                />
                <button
                  type="submit"
                  className="shrink-0 flex items-center gap-1.5 px-3 py-2 rounded-full font-bold text-sm hover:bg-primary/5 transition-colors"
                >
                  <Sparkles size={17} className="text-[#7C5CFF]" />
                  <span className="text-body">Ask <span className="text-[#3D9CF5]">AI</span></span>
                </button>
              </form>

              {/* Divider */}
              <div className="flex items-center gap-4 my-4">
                <div className="h-px bg-border flex-1" />
                <span className="text-muted text-xs whitespace-nowrap">or continue using the filters below</span>
                <div className="h-px bg-border flex-1" />
              </div>
              </>
            )}

            {/* Classic filters */}
            <div className="flex flex-col md:flex-row gap-3">
              {/* h-12 matches the large SearchBar and its Search button */}
              <div className="flex items-stretch bg-surface2 rounded-lg p-1 h-12 shrink-0 self-start">
                {(['sale', 'lease'] as const).map(t => (
                  <button
                    key={t}
                    onClick={() => setListingType(t)}
                    aria-pressed={listingType === t}
                    className={`px-6 rounded-md text-sm font-bold transition-colors ${
                      listingType === t ? 'bg-white text-primaryDk shadow-sm' : 'text-secondary hover:text-body'
                    }`}
                  >
                    {t === 'sale' ? 'Buy' : 'Lease'}
                  </button>
                ))}
              </div>

              {/* The existing component keeps type-ahead and place suggestions;
                  its own Search button submits with the listing type applied. */}
              <div className="flex-1 min-w-0">
                <SearchBar
                  large
                  onSearch={q => navigate(`/listings?q=${encodeURIComponent(q)}&listing=${listingType}`)}
                />
              </div>
            </div>
          </div>

          {/* Sell CTA */}
          <div className="flex justify-center mt-5">
            <Link
              to="/contact"
              className="inline-flex items-center gap-2 text-sm font-semibold text-primaryDk bg-primary/10 hover:bg-primary/15 transition-colors px-4 py-2 rounded-full"
            >
              <Phone size={15} />
              Have a property to sell? Contact us
            </Link>
          </div>
        </div>
      </section>

      <div className="max-w-7xl mx-auto px-4">
        {/* Featured listings */}
        <section className="pt-8 pb-14">
          <div className="flex flex-col gap-4 mb-6 lg:flex-row lg:items-center lg:justify-between">
            <div className="shrink-0">
              <h2 className="text-2xl font-bold text-body">Featured Listings</h2>
              <p className="text-secondary text-sm mt-1">
                {personalized ? 'Handpicked properties just for you' : 'Newest listings on Sonthillu'}
              </p>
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
                onClick={() => navigate(
                  activeType === 'all' ? '/listings' : `/listings?type=${activeType}`
                )}
                className="shrink-0 text-primary text-sm font-semibold flex items-center gap-1 hover:gap-2 transition-all">
                View all <ArrowRight size={14} />
              </button>
            </div>
          </div>

          {loading ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5">
              {[...Array(6)].map((_, i) => (
                <div key={i} className="bg-white rounded-2xl h-60 animate-pulse border border-border" />
              ))}
            </div>
          ) : featured.length === 0 ? (
            <div className="text-center py-16 text-secondary">
              {activeType === 'all'
                ? 'No listings yet.'
                : `No ${TYPES.find(t => t.value === activeType)?.label.toLowerCase()} listed yet.`}
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5">
              {featured.map(p => <PropertyCard key={p.id} property={p} />)}
            </div>
          )}

          {!loading && featured.length > 0 && (
            <div className="flex justify-center mt-8">
              <button
                onClick={() => navigate(
                  activeType === 'all' ? '/listings' : `/listings?type=${activeType}`
                )}
                className="flex items-center gap-2 bg-white hover:bg-surface2 border border-border text-body font-semibold px-6 py-3 rounded-xl transition-colors"
              >
                View All Listings <ArrowRight size={16} />
              </button>
            </div>
          )}
        </section>

        {/* CTA banner — TODO: restore post listing, temporarily disabled
        <section className="mb-16 bg-gradient-to-r from-primary/10 to-accent/5 border border-primary/20 rounded-3xl p-10 flex flex-col md:flex-row items-center justify-between gap-6">
          <div>
            <h3 className="text-2xl font-bold text-body mb-2">Have a property to sell or lease?</h3>
            <p className="text-secondary">List it on Sonthillu and reach thousands of serious buyers.</p>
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
