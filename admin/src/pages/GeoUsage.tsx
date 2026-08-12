import { useEffect, useState } from 'react'
import { supabaseAdmin } from '../lib/supabase'
import { Database, MapPin, Globe, HelpCircle } from 'lucide-react'

/**
 * Where place lookups are being answered from. The point of this page is to
 * show how much search traffic stays on our own infrastructure versus going to
 * the external geocoder — if Photon's share climbs, it's a signal the local
 * gazetteer has gaps (or that we should move to a paid provider).
 */

type Source = 'properties' | 'places' | 'photon' | 'none'

const SOURCES: { key: Source; label: string; hint: string; colour: string; icon: any }[] = [
  { key: 'properties', label: 'Properties table', hint: 'Areas we already list in', colour: '#3ECF8E', icon: Database },
  { key: 'places',     label: 'Places table',     hint: 'Local OSM gazetteer',      colour: '#3D9CF5', icon: MapPin },
  { key: 'photon',     label: 'Photon (external)', hint: 'Third-party geocoder',    colour: '#F0B429', icon: Globe },
  { key: 'none',       label: 'Unresolved',       hint: 'No match anywhere',        colour: '#C7CBD6', icon: HelpCircle },
]

const RANGES = [7, 30, 90]

const REGION_CENTRE = { lat: 17.3850, lng: 78.4867 }   // Hyderabad

/** Stable positive integer from a term, used to build a deterministic row id. */
function hashTerm(s: string) {
  let h = 0
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0
  return Math.abs(h) || 1
}

interface TermRow { term: string; count: number; sources: Set<Source> }

export default function GeoUsage() {
  const [days, setDays] = useState(30)
  const [rows, setRows] = useState<Array<{ day: string; source: Source; count: number }>>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [terms, setTerms] = useState<TermRow[]>([])
  const [coveredCount, setCoveredCount] = useState(0)   // already in places, hidden below
  const [adding, setAdding] = useState<string | null>(null)
  const [added, setAdded] = useState<Record<string, string>>({})   // term -> resolved name
  const [topTerms, setTopTerms] = useState<Array<{ term: string; count: number; sources: Set<Source> }>>([])

  /** What people are actually searching for, regardless of how it was resolved. */
  useEffect(() => {
    let cancelled = false
    supabaseAdmin
      .from('geo_lookup_logs')
      .select('term, source')
      .gte('created_at', new Date(Date.now() - days * 864e5).toISOString())
      .limit(5000)
      .then(({ data, error }) => {
        if (cancelled || error) return
        const byTerm = new Map<string, { term: string; count: number; sources: Set<Source> }>()
        for (const r of (data ?? []) as any[]) {
          const t = String(r.term ?? '').trim().toLowerCase()
          if (!t) continue
          const e = byTerm.get(t) ?? { term: t, count: 0, sources: new Set<Source>() }
          e.count += 1
          e.sources.add(r.source)
          byTerm.set(t, e)
        }
        setTopTerms([...byTerm.values()].sort((a, b) => b.count - a.count).slice(0, 12))
      })
    return () => { cancelled = true }
  }, [days])

  /**
   * The search terms that had to leave our infrastructure. Each one is a
   * candidate for the local gazetteer — adding it means that search is served
   * locally from then on.
   */
  const [refreshTerms, setRefreshTerms] = useState(0)

  useEffect(() => {
    let cancelled = false

    const run = async () => {
      const { data, error } = await supabaseAdmin
        .from('geo_lookup_logs')
        .select('term, source')
        .in('source', ['photon', 'none'])
        .gte('created_at', new Date(Date.now() - days * 864e5).toISOString())
        .limit(2000)
      if (cancelled || error) return

      const byTerm = new Map<string, TermRow>()
      for (const r of (data ?? []) as any[]) {
        const t = String(r.term ?? '').trim().toLowerCase()
        if (!t) continue
        const entry = byTerm.get(t) ?? { term: t, count: 0, sources: new Set<Source>() }
        entry.count += 1
        entry.sources.add(r.source)
        byTerm.set(t, entry)
      }
      const candidates = [...byTerm.values()].sort((a, b) => b.count - a.count).slice(0, 150)

      // The logs are history — a term stays in them forever even after it's been
      // added. Drop anything the places table now covers, so this list only ever
      // shows work still to do.
      const safe = candidates.filter(c => !/[,()]/.test(c.term))   // chars that break PostgREST or()
      if (safe.length) {
        const { data: covered } = await supabaseAdmin
          .from('places')
          .select('name')
          .or(safe.map(c => `name.ilike.%${c.term}%`).join(','))
          .limit(500)
        if (cancelled) return
        const names = (covered ?? []).map((p: any) => String(p.name).toLowerCase())
        const stillMissing = candidates.filter(c => !names.some(n => n.includes(c.term)))
        // Lookups represented by terms we've since added — counted so the
        // header can explain why this list is shorter than the Photon total.
        setCoveredCount(
          candidates
            .filter(c => names.some(n => n.includes(c.term)))
            .reduce((s, c) => s + c.count, 0)
        )
        setTerms(stillMissing.slice(0, 100))
        return
      }
      setCoveredCount(0)
      setTerms(candidates.slice(0, 100))
    }

    run()
    return () => { cancelled = true }
  }, [days, refreshTerms])

  /**
   * Geocode a term and store it in `places`, so the next search for it never
   * leaves our database. Manual/derived rows use negative ids to keep them
   * clearly apart from OSM node ids, which the importer upserts on.
   */
  async function addToPlaces(term: string) {
    setAdding(term)
    // Photon has no SLA and throttles under load, so cap the wait rather than
    // leaving the button spinning indefinitely.
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 8000)
    try {
      // Our own listings first — if we have properties in this area their
      // average position is a good centre, and it costs one fast local query
      // instead of an external round-trip.
      const { data: own } = await supabaseAdmin
        .from('properties')
        .select('latitude, longitude')
        .or(`city.ilike.%${term}%,address.ilike.%${term}%`)
        .eq('status', 'active')
        .not('latitude', 'is', null)
        .limit(20)

      const pts = (own ?? [])
        .map((r: any) => ({ lat: Number(r.latitude), lng: Number(r.longitude) }))
        .filter(p => Number.isFinite(p.lat) && Number.isFinite(p.lng))

      if (pts.length) {
        const centre = {
          lat: pts.reduce((s, p) => s + p.lat, 0) / pts.length,
          lng: pts.reduce((s, p) => s + p.lng, 0) / pts.length,
        }
        const name = term.replace(/\w\S*/g, w => w[0].toUpperCase() + w.slice(1).toLowerCase())
        const { error } = await supabaseAdmin.from('places').upsert({
          id: -Math.abs(hashTerm(term)), name, kind: 'manual',
          latitude: centre.lat, longitude: centre.lng,
        }, { onConflict: 'id' })
        if (error) { alert(`Failed to add: ${error.message}`); return }
        setAdded(prev => ({ ...prev, [term]: name }))
        setRefreshTerms(n => n + 1)
        return
      }

      const res = await fetch(
        `https://photon.komoot.io/api/?limit=3&lang=en&lat=${REGION_CENTRE.lat}&lon=${REGION_CENTRE.lng}` +
        `&q=${encodeURIComponent(term)}`,
        { signal: controller.signal }
      )
      const json = await res.json()
      const best = (json?.features ?? [])
        .map((f: any) => {
          const [lon, lat] = f.geometry?.coordinates ?? []
          const p = f.properties ?? {}
          return { name: String(p.name || p.district || p.city || '').trim(), lat: Number(lat), lng: Number(lon) }
        })
        .find((x: any) => x.name && Number.isFinite(x.lat) && Number.isFinite(x.lng))

      if (!best) { alert(`Couldn't geocode "${term}" — nothing found.`); return }

      const { error } = await supabaseAdmin.from('places').upsert({
        id: -Math.abs(hashTerm(term)),
        name: best.name,
        kind: 'manual',
        latitude: best.lat,
        longitude: best.lng,
      }, { onConflict: 'id' })

      if (error) { alert(`Failed to add: ${error.message}`); return }
      setAdded(prev => ({ ...prev, [term]: best.name }))
      setRefreshTerms(n => n + 1)
    } catch (e: any) {
      alert(
        e?.name === 'AbortError'
          ? `Geocoder timed out looking up "${term}". Photon may be throttling — try again shortly.`
          : `Failed to add: ${e.message}`
      )
    } finally {
      clearTimeout(timer)
      setAdding(null)
    }
  }

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    setError(null)
    supabaseAdmin.rpc('geo_lookup_stats', { p_days: days }).then(({ data, error }) => {
      if (cancelled) return
      if (error) { console.error('Geo stats load error:', error); setError(error.message) }
      setRows((data ?? []) as any[])
      setLoading(false)
    })
    return () => { cancelled = true }
  }, [days])

  const totalsBySource = SOURCES.map(s => ({
    ...s,
    count: rows.filter(r => r.source === s.key).reduce((sum, r) => sum + Number(r.count), 0),
  }))
  const grandTotal = totalsBySource.reduce((s, t) => s + t.count, 0)

  // One bar per day, stacked by source
  const byDay = new Map<string, Record<Source, number>>()
  for (const r of rows) {
    const entry = byDay.get(r.day) ?? { properties: 0, places: 0, photon: 0, none: 0 }
    entry[r.source] = (entry[r.source] ?? 0) + Number(r.count)
    byDay.set(r.day, entry)
  }
  const dayList = [...byDay.entries()].sort(([a], [b]) => a.localeCompare(b))
  const maxDay = Math.max(1, ...dayList.map(([, v]) => v.properties + v.places + v.photon + v.none))

  const externalShare = grandTotal ? Math.round((totalsBySource.find(t => t.key === 'photon')!.count / grandTotal) * 100) : 0

  return (
    <div className="p-6 max-w-6xl">
      <div className="flex items-center justify-between mb-6">
        <div>
          <h2 className="text-base font-semibold text-gray-900">Search Lookups</h2>
          <p className="text-sm text-gray-500 mt-0.5">
            Where place searches are resolved — {grandTotal.toLocaleString('en-IN')} in the last {days} days
          </p>
        </div>
        <div className="flex gap-1.5">
          {RANGES.map(d => (
            <button
              key={d}
              onClick={() => setDays(d)}
              className={`px-2.5 py-1 rounded text-xs font-medium transition-colors ${
                days === d ? 'bg-[#3ECF8E] text-white' : 'bg-white border border-gray-200 text-gray-500 hover:bg-gray-50'
              }`}
            >
              {d}d
            </button>
          ))}
        </div>
      </div>

      {error && (
        <div className="mb-4 bg-red-50 border border-red-200 rounded-lg px-4 py-3 text-xs text-red-700">
          <strong>Error:</strong> {error}
          <p className="mt-1 text-red-600">Has the add_geo_lookup_logs.sql migration been run?</p>
        </div>
      )}

      {/* Totals */}
      <div className="grid grid-cols-4 gap-4 mb-6">
        {totalsBySource.map(({ key, label, hint, colour, icon: Icon, count }) => (
          <div key={key} className="border border-gray-200 rounded-lg p-4 bg-white">
            <div className="flex items-center justify-between mb-3">
              <p className="text-xs text-gray-500 font-medium">{label}</p>
              <Icon size={14} style={{ color: colour }} />
            </div>
            <p className="text-2xl font-semibold text-gray-900 mb-0.5">{loading ? '—' : count.toLocaleString('en-IN')}</p>
            <p className="text-xs text-gray-400">
              {grandTotal ? `${Math.round((count / grandTotal) * 100)}% · ${hint}` : hint}
            </p>
          </div>
        ))}
      </div>

      {/* Share bar */}
      {!loading && grandTotal > 0 && (
        <div className="border border-gray-200 rounded-lg p-4 bg-white mb-6">
          <div className="flex items-center justify-between mb-2">
            <p className="text-xs font-medium text-gray-500">Share of lookups</p>
            <p className="text-xs text-gray-400">
              {100 - externalShare}% served locally · {externalShare}% external
            </p>
          </div>
          <div className="flex h-3 rounded-full overflow-hidden bg-gray-100">
            {totalsBySource.filter(t => t.count > 0).map(t => (
              <div
                key={t.key}
                style={{ width: `${(t.count / grandTotal) * 100}%`, backgroundColor: t.colour }}
                title={`${t.label}: ${t.count}`}
              />
            ))}
          </div>
        </div>
      )}

      {/* What people search for — demand signal, independent of how it resolved */}
      {topTerms.length > 0 && (
        <div className="border border-gray-200 rounded-lg bg-white mb-6 overflow-hidden">
          <div className="px-5 py-4 border-b border-gray-100">
            <p className="text-xs font-medium text-gray-700">Top search terms</p>
            <p className="text-[11px] text-gray-400 mt-0.5">
              Where demand is — areas searched often but with few listings are worth sourcing
            </p>
          </div>
          <div className="p-5 space-y-2">
            {topTerms.map(t => {
              const max = topTerms[0].count || 1
              // Colour by the best source that answered it: our own listings
              // beat the gazetteer, which beats an external call.
              const best: Source = t.sources.has('properties') ? 'properties'
                : t.sources.has('places') ? 'places'
                : t.sources.has('photon') ? 'photon' : 'none'
              const colour = SOURCES.find(s => s.key === best)!.colour
              return (
                <div key={t.term} className="flex items-center gap-3">
                  <span className="text-xs text-gray-700 w-44 truncate" title={t.term}>{t.term}</span>
                  <div className="flex-1 h-2.5 rounded-full bg-gray-100 overflow-hidden">
                    <div
                      className="h-full rounded-full"
                      style={{ width: `${(t.count / max) * 100}%`, backgroundColor: colour }}
                    />
                  </div>
                  <span className="text-xs text-gray-400 w-8 text-right">{t.count}</span>
                </div>
              )
            })}
          </div>
        </div>
      )}

      {/* Terms that left our infrastructure — candidates for the gazetteer */}
      {terms.length > 0 && (
        <div className="border border-gray-200 rounded-lg bg-white mb-6 overflow-hidden">
          <div className="px-5 py-4 border-b border-gray-100 flex items-start justify-between gap-4">
            <div>
              <p className="text-xs font-medium text-gray-700">Searches served externally</p>
              <p className="text-[11px] text-gray-400 mt-0.5">
                Adding one to your places table means that search is answered locally from then on
                {coveredCount > 0 && (
                  <>
                    {' · '}
                    <span className="text-[#3ECF8E] font-medium">
                      {coveredCount} lookup{coveredCount !== 1 ? 's' : ''} already covered
                    </span>
                    {' and hidden'}
                  </>
                )}
              </p>
            </div>
            <span className="text-[11px] text-gray-400 whitespace-nowrap mt-0.5">
              {terms.length} term{terms.length !== 1 ? 's' : ''}
            </span>
          </div>
          {/* Capped height with a sticky header — this list grows with every
              area we don't cover, and shouldn't push the chart off-screen. */}
          <div className="max-h-96 overflow-y-auto">
          <table className="w-full">
            <thead className="sticky top-0 z-10">
              <tr className="border-b border-gray-100 bg-gray-50">
                <th className="text-left px-5 py-2 text-xs font-medium text-gray-500 bg-gray-50">Search term</th>
                <th className="text-left px-4 py-2 text-xs font-medium text-gray-500 bg-gray-50">Times</th>
                <th className="text-left px-4 py-2 text-xs font-medium text-gray-500 bg-gray-50">Result</th>
                <th className="px-4 py-2 bg-gray-50" />
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-50">
              {terms.map(t => (
                <tr key={t.term} className="hover:bg-gray-50/50">
                  <td className="px-5 py-2.5 text-sm text-gray-800">{t.term}</td>
                  <td className="px-4 py-2.5 text-xs text-gray-500">{t.count}</td>
                  <td className="px-4 py-2.5">
                    {t.sources.has('none') ? (
                      <span className="inline-flex px-1.5 py-0.5 rounded text-[10px] font-medium bg-gray-100 text-gray-500 border border-gray-200">
                        unresolved
                      </span>
                    ) : (
                      <span className="inline-flex px-1.5 py-0.5 rounded text-[10px] font-medium bg-amber-50 text-amber-700 border border-amber-200">
                        photon
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-2.5 text-right">
                    {added[t.term] ? (
                      <span className="text-[11px] font-medium text-[#3ECF8E]">Added as “{added[t.term]}”</span>
                    ) : (
                      <button
                        onClick={() => addToPlaces(t.term)}
                        disabled={adding === t.term}
                        className="text-[11px] font-medium px-2.5 py-1 rounded border border-gray-200 text-gray-600 hover:bg-gray-50 disabled:opacity-50"
                      >
                        {adding === t.term ? 'Adding…' : 'Add to places'}
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          </div>
        </div>
      )}

      {/* Daily stacked bars */}
      <div className="border border-gray-200 rounded-lg p-5 bg-white">
        <div className="flex items-center justify-between mb-4">
          <p className="text-xs font-medium text-gray-500">Lookups per day</p>
          <div className="flex gap-3">
            {SOURCES.map(s => (
              <div key={s.key} className="flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-sm" style={{ backgroundColor: s.colour }} />
                <span className="text-[10px] text-gray-500">{s.label}</span>
              </div>
            ))}
          </div>
        </div>

        {loading ? (
          <p className="text-xs text-gray-400 py-12 text-center">Loading…</p>
        ) : dayList.length === 0 ? (
          <p className="text-xs text-gray-400 py-12 text-center">
            No lookups recorded yet — search for a place on the site to generate data.
          </p>
        ) : (
          // items-stretch (not items-end): each column must fill the row's
          // height, otherwise the percentage-height bars inside resolve
          // against an auto-height parent and collapse to nothing.
          <div className="flex items-stretch gap-1 h-48">
            {dayList.map(([day, v]) => {
              const total = v.properties + v.places + v.photon + v.none
              return (
                <div key={day} className="flex-1 h-full flex flex-col justify-end group relative min-w-0">
                  {/* minHeight keeps a quiet day visible next to a busy one */}
                  <div
                    className="w-full flex flex-col-reverse rounded-t overflow-hidden"
                    style={{ height: `${(total / maxDay) * 100}%`, minHeight: total > 0 ? 3 : 0 }}
                  >
                    {SOURCES.map(s => v[s.key] > 0 && (
                      <div
                        key={s.key}
                        style={{ height: `${(v[s.key] / total) * 100}%`, backgroundColor: s.colour }}
                      />
                    ))}
                  </div>
                  {/* Tooltip */}
                  <div className="absolute bottom-full mb-1 left-1/2 -translate-x-1/2 hidden group-hover:block z-10 bg-gray-900 text-white text-[10px] rounded px-2 py-1 whitespace-nowrap">
                    <p className="font-semibold mb-0.5">{new Date(day).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}</p>
                    {SOURCES.filter(s => v[s.key] > 0).map(s => (
                      <p key={s.key}>{s.label}: {v[s.key]}</p>
                    ))}
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </div>
    </div>
  )
}
