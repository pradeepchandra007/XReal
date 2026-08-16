import { useEffect, useState, useRef, useCallback } from 'react'
import { useSearchParams } from 'react-router-dom'
import { SlidersHorizontal, X, MapPin } from 'lucide-react'
import SearchBar from '../components/SearchBar'
import { supabase } from '../lib/supabase'
import { typeLabel } from '../lib/propertyTypes'
import { useAuth } from '../context/AuthContext'
import PropertyCard from '../components/PropertyCard'
import { resolvePlace, boundingBox, distanceKm } from '../lib/geo'
import type { Property } from '../types'

const PAGE_SIZE = 12
const RADIUS_OPTIONS = [5, 10, 25]
const DEFAULT_RADIUS_KM = 10
const TYPES = ['apartment', 'house', 'villa', 'land', 'orr_plot', 'commercial']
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
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(0)
  const [hasMore, setHasMore] = useState(true)
  const [loading, setLoading] = useState(true)
  const [loadingMore, setLoadingMore] = useState(false)
  const [savedIds, setSavedIds] = useState<Set<string>>(new Set())
  const [showFilters, setShowFilters] = useState(false)
  const sentinelRef = useRef<HTMLDivElement>(null)

  const [queries, setQueries] = useState<string[]>(params.get('q') ? [params.get('q')!] : [])
  const [searchInput, setSearchInput] = useState('')
  const [selectedTypes, setSelectedTypes] = useState<string[]>(params.get('type') ? [params.get('type')!] : [])
  const [listingType, setListingType] = useState(params.get('listing') ?? '')
  const [condition, setCondition] = useState('')   // '' | 'new' | 'resale'
  const [priceRange, setPriceRange] = useState<null | typeof PRICE_RANGES[0]>(null)
  const [radiusKm, setRadiusKm] = useState(DEFAULT_RADIUS_KM)
  const [nearby, setNearby] = useState<Array<Property & { _distanceKm: number }>>([])
  const [nearbyLoading, setNearbyLoading] = useState(false)
  // One centre per resolved search term. Kept so the Nearby section (and its
  // radius chips) stay on screen even when the current radius returns nothing —
  // otherwise the control that would widen the search disappears exactly when
  // it's needed.
  const [nearbyCentres, setNearbyCentres] = useState<Array<{ term: string; coords: { lat: number; lng: number } }>>([])

  // Sync from URL params on navigation
  useEffect(() => {
    if (params.get('q')) setQueries([params.get('q')!])
    if (params.get('type')) setSelectedTypes([params.get('type')!])
    // Set by the home page's Buy/Lease toggle
    if (params.get('listing')) setListingType(params.get('listing')!)
  }, [params.get('q'), params.get('type'), params.get('listing')])

  // Radius is a refinement of one search, not a sticky preference — widening
  // to 25km for one area shouldn't silently still apply to the next search.
  useEffect(() => { setRadiusKm(DEFAULT_RADIUS_KM) }, [queries])

  const addQuery = (q: string) => {
    const trimmed = q.trim()
    if (trimmed && !queries.includes(trimmed)) setQueries(prev => [...prev, trimmed])
    setSearchInput('')
  }
  const removeQuery = (q: string) => setQueries(prev => prev.filter(x => x !== q))

  const buildQuery = useCallback((p: number) => {
    const from = p * PAGE_SIZE
    const to   = from + PAGE_SIZE - 1
    let q = supabase.from('properties').select('*', { count: 'exact' }).eq('status', 'active')
    if (selectedTypes.length) q = q.in('type', selectedTypes)
    if (listingType)  q = q.eq('listing_type', listingType)
    if (condition)    q = q.eq('property_condition', condition)
    if (priceRange)   q = q.gte('price', priceRange.min).lte('price', priceRange.max)
    if (queries.length) {
      const orClauses = queries.map(term =>
        `title.ilike.%${term}%,city.ilike.%${term}%,state.ilike.%${term}%,address.ilike.%${term}%`
      ).join(',')
      q = q.or(orClauses)
    }
    // Boosted listings first, newest within the same priority
    return q
      .order('priority', { ascending: false })
      .order('created_at', { ascending: false })
      .range(from, to)
  }, [selectedTypes, listingType, condition, priceRange, queries])

  // Reset + initial load when filters change
  useEffect(() => {
    let cancelled = false
    const load = async () => {
      setLoading(true)
      setProperties([])
      setPage(0)
      setHasMore(true)
      const { data, count } = await buildQuery(0)
      if (cancelled) return
      const items = (data ?? []) as Property[]
      setProperties(items)
      setTotal(count ?? 0)
      setHasMore(items.length < (count ?? 0))
      setPage(0)
      setLoading(false)
    }
    load()
    return () => { cancelled = true }
  }, [selectedTypes, listingType, condition, priceRange, queries])

  // Nearby results: resolve the searched place to coordinates, then pull active
  // listings inside a bounding box around it. The box is a cheap indexed
  // pre-filter — the exact circular radius is applied below with distanceKm.
  useEffect(() => {
    let cancelled = false

    if (!queries.length) { setNearby([]); setNearbyCentres([]); return }

    const run = async () => {
      setNearbyLoading(true)

      // Every search term gets its own centre — the text search already ORs
      // across terms, so nearby should too. Using only the newest term meant
      // adding a second area silently dropped the first.
      const resolved = await Promise.all(
        queries.map(async term => ({ term, coords: await resolvePlace(term) }))
      )
      if (cancelled) return
      const centres = resolved.filter((r): r is { term: string; coords: { lat: number; lng: number } } => !!r.coords)
      setNearbyCentres(centres)
      if (!centres.length) { setNearby([]); setNearbyLoading(false); return }

      const batches = await Promise.all(centres.map(async ({ coords }) => {
        const box = boundingBox(coords, radiusKm)
        let q = supabase.from('properties').select('*').eq('status', 'active')
          .gte('latitude', box.minLat).lte('latitude', box.maxLat)
          .gte('longitude', box.minLng).lte('longitude', box.maxLng)
        // Respect the other active filters so "nearby" isn't a loophole around them
        if (selectedTypes.length) q = q.in('type', selectedTypes)
        if (listingType) q = q.eq('listing_type', listingType)
        if (condition) q = q.eq('property_condition', condition)
        if (priceRange) q = q.gte('price', priceRange.min).lte('price', priceRange.max)
        const { data } = await q.limit(100)
        return (data ?? []) as Property[]
      }))
      if (cancelled) return

      // Union of all areas. A property near two of the searched places should
      // appear once, labelled with whichever is closest.
      const byId = new Map<string, Property & { _distanceKm: number }>()
      for (const p of batches.flat()) {
        const d = Math.min(
          ...centres.map(c => distanceKm(c.coords, { lat: Number(p.latitude), lng: Number(p.longitude) }))
        )
        if (!Number.isFinite(d) || d > radiusKm) continue
        const existing = byId.get(p.id)
        if (!existing || d < existing._distanceKm) byId.set(p.id, { ...p, _distanceKm: d })
      }

      // Exact matches are removed at render time, not here — otherwise this
      // would depend on `properties` and refetch on every infinite-scroll page.
      // Distance first, but compared at the precision the card actually shows
      // (one decimal). Raw values differ by metres, so an exact comparison
      // never ties and the boost would never apply — yet both cards read
      // "3.7 km away", making the order look arbitrary.
      const band = (d: number) => Math.round(d * 10)
      setNearby([...byId.values()].sort((a, b) =>
        (band(a._distanceKm) - band(b._distanceKm)) || ((b.priority ?? 0) - (a.priority ?? 0))
      ))
      setNearbyLoading(false)
    }

    run()
    return () => { cancelled = true }
  }, [queries, radiusKm, selectedTypes, listingType, condition, priceRange])

  // Load more on scroll
  const loadMore = useCallback(async () => {
    if (loadingMore || !hasMore) return
    setLoadingMore(true)
    const nextPage = page + 1
    const { data, count } = await buildQuery(nextPage)
    const items = (data ?? []) as Property[]
    setProperties(prev => [...prev, ...items])
    setTotal(count ?? 0)
    setPage(nextPage)
    setHasMore(properties.length + items.length < (count ?? 0))
    setLoadingMore(false)
  }, [loadingMore, hasMore, page, properties.length, buildQuery])

  // Intersection observer on sentinel div
  useEffect(() => {
    const el = sentinelRef.current
    if (!el) return
    const observer = new IntersectionObserver(
      entries => { if (entries[0].isIntersecting) loadMore() },
      { rootMargin: '200px' }
    )
    observer.observe(el)
    return () => observer.disconnect()
  }, [loadMore])

  useEffect(() => {
    if (!user) return
    supabase.from('saved_properties').select('property_id').eq('user_id', user.id)
      .then(({ data }) => setSavedIds(new Set((data ?? []).map((r: any) => r.property_id))))
  }, [user])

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

  const toggleType = (t: string) =>
    setSelectedTypes(prev => prev.includes(t) ? prev.filter(x => x !== t) : [...prev, t])

  const clearFilters = () => { setSelectedTypes([]); setListingType(''); setCondition(''); setPriceRange(null); setQueries([]); setSearchInput('') }
  const hasFilters = !!(selectedTypes.length || listingType || condition || priceRange || queries.length)

  // Drop anything already shown as an exact text match
  const loadedIds = new Set(properties.map(p => p.id))
  const nearbyResults = nearby.filter(p => !loadedIds.has(p.id))
  // Show the section whenever we resolved at least one place, results or not
  const showNearby = queries.length > 0 && nearbyCentres.length > 0
  // "Kompally", or "Kompally or Gandipet" for multiple areas
  const nearbyLabel = nearbyCentres.length > 1
    ? nearbyCentres.slice(0, -1).map(c => c.term).join(', ') + ' or ' + nearbyCentres[nearbyCentres.length - 1].term
    : nearbyCentres[0]?.term ?? ''

  return (
    <div className="max-w-7xl mx-auto px-4 pt-5 pb-10">
      <div className="flex items-center justify-between mb-3 gap-4 flex-wrap">
        <div>
          <h1 className="text-2xl font-bold text-body">Properties</h1>
          <p className="text-secondary text-xs mt-0.5">
            {loading
              ? '…'
              : total > 0
                ? `${total} listing${total !== 1 ? 's' : ''} found`
                // No exact matches, but nearby results are shown below — saying
                // "0 listings found" above a full grid reads as a bug.
                : nearbyResults.length > 0
                  ? `No exact matches — showing ${nearbyResults.length} nearby`
                  : 'No listings found'}
          </p>

          {/* Surfaced here rather than only inside the filter panel — new vs
              resale is the split people sort by first, so it shouldn't need
              two clicks to reach. */}
          <div className="flex items-center gap-1.5 mt-2">
            {[{ value: '', label: 'All' }, { value: 'new', label: 'Brand New' }, { value: 'resale', label: 'Resale' }].map(c => (
              <button
                key={c.value || 'all'}
                onClick={() => setCondition(c.value)}
                className={`px-3 py-1.5 rounded-full text-xs font-semibold border transition-colors ${
                  condition === c.value
                    ? 'bg-primary border-primary text-white'
                    : 'bg-white border-border text-secondary hover:text-body hover:border-primary/40'
                }`}
              >
                {c.label}
              </button>
            ))}
          </div>
        </div>
        <div className="flex gap-3 flex-1 min-w-[20rem] max-w-3xl">
          <div className="flex-1">
            <SearchBar
              value={searchInput}
              onSearch={addQuery}
              chips={queries}
              onRemoveChip={removeQuery}
              onClearAll={clearFilters}
            />
          </div>
          <button
            onClick={() => setShowFilters(f => !f)}
            className={`flex items-center gap-2 px-4 h-10 rounded-lg border text-sm font-medium transition-colors shrink-0 ${
              showFilters || selectedTypes.length || listingType || condition || priceRange
                ? 'bg-primary border-primary text-white'
                : 'border-border text-secondary hover:text-body bg-white'
            }`}
          >
            <SlidersHorizontal size={15} />
            Filters{selectedTypes.length || listingType || condition || priceRange ? ' •' : ''}
          </button>
        </div>
      </div>

      {/* Active filter pills. Search terms aren't here — they live inside the
          search field itself as tokens. */}
      {hasFilters && (
        <div className="flex flex-wrap items-center gap-2 mb-6 -mt-2">
          {selectedTypes.map(t => (
            <span key={t} className="flex items-center gap-1.5 bg-primary/10 text-primaryDk border border-primary/20 rounded-full px-3 py-1 text-sm font-medium capitalize">
              {t}
              <button onClick={() => toggleType(t)} className="hover:text-primary"><X size={13} /></button>
            </span>
          ))}
          {listingType && (
            <span className="flex items-center gap-1.5 bg-primary/10 text-primaryDk border border-primary/20 rounded-full px-3 py-1 text-sm font-medium capitalize">
              For {listingType}
              <button onClick={() => setListingType('')} className="hover:text-primary"><X size={13} /></button>
            </span>
          )}
          {condition && (
            <span className="flex items-center gap-1.5 bg-primary/10 text-primaryDk border border-primary/20 rounded-full px-3 py-1 text-sm font-medium">
              {condition === 'new' ? 'Brand New' : 'Resale'}
              <button onClick={() => setCondition('')} className="hover:text-primary"><X size={13} /></button>
            </span>
          )}
          {priceRange && (
            <span className="flex items-center gap-1.5 bg-primary/10 text-primaryDk border border-primary/20 rounded-full px-3 py-1 text-sm font-medium">
              {priceRange.label}
              <button onClick={() => setPriceRange(null)} className="hover:text-primary"><X size={13} /></button>
            </span>
          )}
        </div>
      )}

      {/* Filter panel */}
      {showFilters && (
        <div className="bg-white border border-border rounded-2xl p-6 mb-8 grid grid-cols-1 md:grid-cols-3 gap-6 shadow-sm">
          <div>
            <p className="text-xs font-semibold text-secondary uppercase tracking-wider mb-3">Property Type</p>
            <div className="flex flex-wrap gap-2">
              {TYPES.map(t => (
                <button key={t} onClick={() => toggleType(t)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors border ${
                    selectedTypes.includes(t) ? 'bg-primary border-primary text-white' : 'border-border text-secondary hover:text-body bg-white'
                  }`}>
                  {typeLabel(t)}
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
            <p className="text-xs font-semibold text-secondary uppercase tracking-wider mb-3">Property Condition</p>
            <div className="flex gap-2">
              {/* '' is the All state — an explicit option is clearer than
                  expecting people to click the active chip to unset it */}
              {[{ value: '', label: 'All' }, { value: 'new', label: 'Brand New' }, { value: 'resale', label: 'Resale' }].map(c => (
                <button key={c.value || 'all'} onClick={() => setCondition(c.value)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors border ${
                    condition === c.value ? 'bg-primary border-primary text-white' : 'border-border text-secondary hover:text-body bg-white'
                  }`}>
                  {c.label}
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
          {queries.length > 0 && (
            <div>
              <p className="text-xs font-semibold text-secondary uppercase tracking-wider mb-3">Nearby Radius</p>
              <div className="flex gap-2">
                {RADIUS_OPTIONS.map(r => (
                  <button key={r} onClick={() => setRadiusKm(r)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors border ${
                      radiusKm === r ? 'bg-primary border-primary text-white' : 'border-border text-secondary hover:text-body bg-white'
                    }`}>
                    {r} km
                  </button>
                ))}
              </div>
            </div>
          )}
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
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5">
          {[...Array(6)].map((_, i) => <div key={i} className="bg-white rounded-2xl h-60 animate-pulse border border-border" />)}
        </div>
      ) : properties.length === 0 && nearbyResults.length === 0 && !showNearby ? (
        <div className="text-center py-24 text-secondary">
          <p className="text-lg mb-2">No properties found</p>
          {hasFilters && <button onClick={clearFilters} className="text-primary text-sm font-medium">Clear filters</button>}
        </div>
      ) : (
        <>
          {properties.length > 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5">
              {properties.map(p => (
                <PropertyCard key={p.id} property={p} isSaved={savedIds.has(p.id)} onToggleSave={user ? () => toggleSaved(p.id) : undefined} />
              ))}
            </div>
          )}

          {/* Infinite scroll sentinel — only takes up space while there's
              another page to pull in, so Nearby isn't pushed off screen. */}
          <div
            ref={sentinelRef}
            className={`flex items-center justify-center ${hasMore ? 'h-16 mt-6' : 'h-0'}`}
          >
            {loadingMore && (
              <div className="flex gap-1.5">
                {[0,1,2].map(i => (
                  <div key={i} className="w-2 h-2 rounded-full bg-primary animate-bounce" style={{ animationDelay: `${i * 0.15}s` }} />
                ))}
              </div>
            )}
          </div>

          {/* Nearby — listings that didn't match the text but are close by */}
          {!hasMore && showNearby && (
            <section className="mt-8">
              <div className="flex items-center justify-between gap-4 mb-1 flex-wrap">
                <h2 className="text-xl font-bold text-body flex items-center gap-2">
                  <MapPin size={18} className="text-primary" />
                  Nearby properties
                </h2>
                <div className="flex gap-1.5">
                  {RADIUS_OPTIONS.map(r => (
                    <button key={r} onClick={() => setRadiusKm(r)}
                      className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors border ${
                        radiusKm === r ? 'bg-primary border-primary text-white' : 'border-border text-secondary hover:text-body bg-white'
                      }`}>
                      {r} km
                    </button>
                  ))}
                </div>
              </div>
              <p className="text-secondary text-sm mb-6">
                Within {radiusKm} km of {nearbyLabel}
              </p>
              {nearbyResults.length > 0 ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5">
                  {nearbyResults.map(p => (
                    <div key={p.id} className="relative">
                      <span className="absolute top-3 right-3 z-10 bg-white/95 backdrop-blur text-body text-[11px] font-semibold px-2 py-1 rounded-full shadow-sm">
                        {p._distanceKm < 1 ? `${Math.round(p._distanceKm * 1000)} m` : `${p._distanceKm.toFixed(1)} km`} away
                      </span>
                      <PropertyCard property={p} isSaved={savedIds.has(p.id)} onToggleSave={user ? () => toggleSaved(p.id) : undefined} />
                    </div>
                  ))}
                </div>
              ) : (
                <div className="text-center py-12 text-secondary bg-white border border-border rounded-2xl">
                  <p className="text-sm">
                    {nearbyLoading
                      ? 'Looking for nearby properties…'
                      : `Nothing within ${radiusKm} km of ${nearbyLabel}.`}
                  </p>
                  {!nearbyLoading && radiusKm < RADIUS_OPTIONS[RADIUS_OPTIONS.length - 1] && (
                    <button
                      onClick={() => setRadiusKm(RADIUS_OPTIONS[RADIUS_OPTIONS.length - 1])}
                      className="text-primary text-sm font-medium mt-2 hover:underline"
                    >
                      Try {RADIUS_OPTIONS[RADIUS_OPTIONS.length - 1]} km instead
                    </button>
                  )}
                </div>
              )}
            </section>
          )}

          {nearbyLoading && properties.length === 0 && (
            <p className="text-center text-sm text-secondary py-8">Looking for nearby properties…</p>
          )}
        </>
      )}
    </div>
  )
}
