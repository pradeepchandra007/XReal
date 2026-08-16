import { useState, useEffect, useRef } from 'react'
import { useNavigate } from 'react-router-dom'
import { Search, MapPin, Home, X } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { typeLabel } from '../lib/propertyTypes'
import { suggestPlaces, getCurrentLocation } from '../lib/geo'

interface Suggestion {
  type: 'city' | 'property'
  label: string
  sub?: string
  id?: string
}


interface Props {
  large?: boolean
  /** When provided, selecting a suggestion calls this instead of navigating */
  onSearch?: (q: string) => void
  /** Controlled value — when using onSearch mode */
  value?: string
  /** Active search terms, rendered as removable tokens inside the field */
  chips?: string[]
  onRemoveChip?: (chip: string) => void
  /** When set, a × at the end of the field clears search terms and filters */
  onClearAll?: () => void
}

export default function SearchBar({ large, onSearch, value: controlledValue, chips = [], onRemoveChip, onClearAll }: Props) {
  const navigate = useNavigate()
  const [query, setQuery] = useState(controlledValue ?? '')
  const [suggestions, setSuggestions] = useState<Suggestion[]>([])
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(-1)
  const wrapRef = useRef<HTMLDivElement>(null)
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  // Close on outside click
  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false)
      }
    }
    document.addEventListener('mousedown', handler)
    return () => document.removeEventListener('mousedown', handler)
  }, [])

  // Debounced fetch
  useEffect(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current)
    if (!query.trim() || query.length < 2) {
      setSuggestions([])
      setOpen(false)
      return
    }
    debounceRef.current = setTimeout(async () => {
      const q = query.toLowerCase()

      // Fetch matching properties (all listed types)
      const { data } = await supabase
        .from('properties')
        .select('id, title, city, state, address, type')
        .or(`title.ilike.%${q}%,city.ilike.%${q}%,state.ilike.%${q}%,address.ilike.%${q}%`)
        .eq('status', 'active')
        .in('type', ['apartment', 'house', 'villa', 'land', 'orr_plot', 'commercial'])
        .limit(10)

      // Deduplicate cities/areas
      const citySet = new Set<string>()
      const citySuggestions: Suggestion[] = []
      const propertySuggestions: Suggestion[] = []

      // Don't bail on a null/errored result — the place-name fallback below
      // is exactly what should run when we have no local matches.
      for (const p of data ?? []) {
        if (p.city?.toLowerCase().includes(q) && !citySet.has(p.city)) {
          citySet.add(p.city)
          citySuggestions.push({ type: 'city', label: p.city, sub: p.state })
        }
        // Match address area (e.g. "Kompally") — show as a location suggestion.
        // Pick the comma-separated segment that actually contains the query;
        // blindly taking the first one surfaces the street ("Plot 5") instead.
        if (p.address?.toLowerCase().includes(q)) {
          const segments = p.address.split(',').map((s: string) => s.trim()).filter(Boolean)
          const area = segments.find((s: string) => s.toLowerCase().includes(q)) ?? segments[0]
          if (area && !citySet.has(area)) {
            citySet.add(area)
            citySuggestions.push({ type: 'city', label: area, sub: p.city })
          }
        }
        if (p.title?.toLowerCase().includes(q) || p.address?.toLowerCase().includes(q)) {
          propertySuggestions.push({ type: 'property', label: p.title, sub: `${p.address ? p.address + ' · ' : ''}${p.city} · ${typeLabel(p.type)}`, id: p.id })
        }
      }

      let cities = citySuggestions.slice(0, 3)

      // Nothing local matched — offer the place itself so the user can still
      // search it and get nearby results.
      if (cities.length === 0) {
        // Bias to the visitor's location when we have it, so results are local
        const places = await suggestPlaces(query, await getCurrentLocation())
        cities = places.slice(0, 3).map(name => ({ type: 'city' as const, label: name, sub: 'Search nearby' }))
      }

      const combined = [...cities, ...propertySuggestions.slice(0, 5)]
      setSuggestions(combined)
      setOpen(combined.length > 0)
      setActive(-1)
    }, 220)
  }, [query])

  // Sync internal state when controlled value changes externally (e.g. cleared from parent)
  useEffect(() => {
    if (controlledValue !== undefined) setQuery(controlledValue)
  }, [controlledValue])

  const pick = (s: Suggestion) => {
    setOpen(false)
    if (onSearch) {
      if (s.type === 'property' && s.id) {
        navigate(`/property/${s.id}`)
      } else {
        onSearch(s.label)
        setQuery('')      // clear input so user can type another location
        setSuggestions([])
      }
    } else {
      if (s.type === 'property' && s.id) {
        navigate(`/property/${s.id}`)
      } else {
        navigate(`/listings?q=${encodeURIComponent(s.label)}`)
      }
      setQuery('')
    }
  }

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    setOpen(false)
    if (active >= 0 && visible[active]) {
      pick(visible[active])
    } else if (query.trim()) {
      if (onSearch) {
        onSearch(query)
        setQuery('')
      } else {
        navigate(`/listings?q=${encodeURIComponent(query)}`)
        setQuery('')
      }
    }
  }

  const hasQuery = query.trim().length >= 2
  const visible = suggestions

  const handleKey = (e: React.KeyboardEvent) => {
    if (!open) return
    if (e.key === 'ArrowDown') { e.preventDefault(); setActive(a => Math.min(a + 1, visible.length - 1)) }
    if (e.key === 'ArrowUp')   { e.preventDefault(); setActive(a => Math.max(a - 1, -1)) }
    if (e.key === 'Escape')    { setOpen(false); setActive(-1) }
  }

  return (
    <div ref={wrapRef} className="relative w-full">
      <form onSubmit={handleSubmit} className="flex gap-3">
        {/* The wrapper carries the border so chips can sit inside the field
            alongside the input; the input itself is stripped of its own. */}
        <div
          className={`flex-1 flex items-center gap-1.5 flex-wrap bg-white border-[1.5px] border-border rounded-lg px-3 focus-within:border-primary transition-colors ${
            large ? 'min-h-12 py-1.5' : 'min-h-10 py-1'
          }`}
        >
          <Search size={large ? 18 : 15} className="text-muted shrink-0" />

          {chips.map(chip => (
            <span
              key={chip}
              className="flex items-center gap-1 bg-primary/10 text-primaryDk border border-primary/20 rounded-full pl-2.5 pr-1.5 py-0.5 text-xs font-medium shrink-0"
            >
              {chip}
              <button
                type="button"
                onClick={() => onRemoveChip?.(chip)}
                className="hover:text-primary"
                aria-label={`Remove ${chip}`}
              >
                <X size={12} />
              </button>
            </span>
          ))}

          <input
            value={query}
            onChange={e => { setQuery(e.target.value); setOpen(true) }}
            onKeyDown={e => {
              // Backspace on an empty input removes the last chip — standard
              // token-field behaviour
              if (e.key === 'Backspace' && !query && chips.length) onRemoveChip?.(chips[chips.length - 1])
              handleKey(e)
            }}
            onFocus={() => suggestions.length > 0 && setOpen(true)}
            placeholder={chips.length ? 'Add another area…' : 'Search by city, area or property name...'}
            className={`flex-1 min-w-[8rem] !border-0 !bg-transparent !px-0 !py-0 focus:!border-0 ${large ? 'text-base' : 'text-sm'}`}
            autoComplete="off"
          />

          {/* One control: clears what's typed, the tokens, and any filters —
              whichever of those are actually set. */}
          {(query || (onClearAll && chips.length > 0)) && (
            <button
              type="button"
              title={onClearAll ? 'Clear search and filters' : 'Clear'}
              aria-label={onClearAll ? 'Clear search and filters' : 'Clear'}
              onClick={() => {
                setQuery('')
                setSuggestions([])
                setOpen(false)
                onClearAll?.()
              }}
              className="text-muted hover:text-body shrink-0"
            >
              <X size={15} />
            </button>
          )}
        </div>
        <button
          type="submit"
          className={`bg-primary hover:bg-primaryDk text-white px-6 rounded-lg font-semibold flex items-center gap-2 transition-colors shrink-0 shadow-sm ${large ? 'h-12' : 'h-10 text-sm'}`}
        >
          Search
        </button>
      </form>

      {/* Dropdown */}
      {open && visible.length > 0 && (
        <div className="absolute top-full left-0 right-0 mt-2 bg-white border border-border rounded-2xl shadow-lg overflow-hidden z-50">
          {/* Footer — clickable "Search all" at top */}
          {hasQuery && (
            <button
              onMouseDown={() => {
                setOpen(false)
                if (query.trim()) {
                  if (onSearch) {
                    onSearch(query)
                    setQuery('')
                  } else {
                    navigate(`/listings?q=${encodeURIComponent(query)}`)
                    setQuery('')
                  }
                }
              }}
              className="w-full flex items-center justify-between px-4 py-2.5 border-b border-border bg-surface2 hover:bg-primary/5 transition-colors"
            >
              <span className="text-xs text-muted">Search all results for</span>
              <span className="text-xs font-semibold text-primary">"{query}" →</span>
            </button>
          )}

          {/* Cities group */}
          {visible.some(s => s.type === 'city') && (
            <>
              <div className="px-4 pt-3 pb-1">
                <p className="text-[10px] font-bold text-muted uppercase tracking-widest">Cities</p>
              </div>
              {visible.filter(s => s.type === 'city').map((s, i) => {
                const idx = visible.indexOf(s)
                return (
                  <button
                    key={`city-${i}`}
                    onMouseDown={() => pick(s)}
                    className={`w-full flex items-center gap-3 px-4 py-2.5 text-left transition-colors ${active === idx ? 'bg-primary/8' : 'hover:bg-surface2'}`}
                  >
                    <div className="w-8 h-8 rounded-lg bg-primary/10 flex items-center justify-center shrink-0">
                      <MapPin size={15} className="text-primary" />
                    </div>
                    <div>
                      <p className="text-body text-sm font-semibold">{highlight(s.label, query)}</p>
                      {s.sub && <p className="text-muted text-xs">{s.sub}</p>}
                    </div>
                  </button>
                )
              })}
            </>
          )}

          {/* Properties group */}
          {visible.some(s => s.type === 'property') && (
            <>
              <div className={`px-4 pb-1 ${visible.some(s => s.type === 'city') ? 'pt-2 border-t border-border mt-1' : 'pt-3'}`}>
                <p className="text-[10px] font-bold text-muted uppercase tracking-widest">Properties</p>
              </div>
              {visible.filter(s => s.type === 'property').map((s, i) => {
                const idx = visible.indexOf(s)
                return (
                  <button
                    key={`prop-${i}`}
                    onMouseDown={() => pick(s)}
                    className={`w-full flex items-center gap-3 px-4 py-2.5 text-left transition-colors ${active === idx ? 'bg-primary/8' : 'hover:bg-surface2'}`}
                  >
                    <div className="w-8 h-8 rounded-lg bg-surface2 flex items-center justify-center shrink-0">
                      <Home size={14} className="text-secondary" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-body text-sm font-medium truncate">{highlight(s.label, query)}</p>
                      {s.sub && <p className="text-muted text-xs capitalize">{s.sub}</p>}
                    </div>
                  </button>
                )
              })}
            </>
          )}

        </div>
      )}
    </div>
  )
}

// Highlight matching substring
function highlight(text: string, query: string) {
  // Near-me suggestions have no query to highlight against
  if (!query.trim()) return <span>{text}</span>
  const idx = text.toLowerCase().indexOf(query.toLowerCase())
  if (idx === -1) return <span>{text}</span>
  return (
    <span>
      {text.slice(0, idx)}
      <mark className="bg-primary/20 text-primaryDk rounded px-0.5 font-semibold">{text.slice(idx, idx + query.length)}</mark>
      {text.slice(idx + query.length)}
    </span>
  )
}
