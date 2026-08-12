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

export default function GeoUsage() {
  const [days, setDays] = useState(30)
  const [rows, setRows] = useState<Array<{ day: string; source: Source; count: number }>>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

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
          <div className="flex items-end gap-1 h-48">
            {dayList.map(([day, v]) => {
              const total = v.properties + v.places + v.photon + v.none
              return (
                <div key={day} className="flex-1 flex flex-col justify-end group relative min-w-0">
                  <div
                    className="w-full flex flex-col-reverse rounded-t overflow-hidden"
                    style={{ height: `${(total / maxDay) * 100}%` }}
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
