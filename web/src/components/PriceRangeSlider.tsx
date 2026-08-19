import { useEffect, useState } from 'react'

export interface PriceRange {
  min: number
  max: number
  label: string
}

/**
 * Price stops, in rupees.
 *
 * Deliberately not a linear scale. Listings run from a few lakh to tens of
 * crores, so a linear slider would bunch every realistic budget into the first
 * few pixels. Sliding over an index into these stops keeps each drag step
 * meaningful at both ends.
 *
 * The last stop is open-ended — "no upper limit" is a real answer.
 */
const STOPS = [
  0, 1_000_000, 2_500_000, 5_000_000, 7_500_000, 10_000_000,
  15_000_000, 20_000_000, 30_000_000, 50_000_000, 100_000_000,
  Number.POSITIVE_INFINITY,
]
const LAST = STOPS.length - 1

function formatStop(n: number): string {
  if (!Number.isFinite(n)) return 'Any'
  if (n === 0) return '₹0'
  if (n >= 10_000_000) return `₹${(n / 10_000_000).toFixed(2).replace(/\.?0+$/, '')}Cr`
  if (n >= 100_000) return `₹${(n / 100_000).toFixed(2).replace(/\.?0+$/, '')}L`
  return `₹${n.toLocaleString('en-IN')}`
}

export function labelFor(loIdx: number, hiIdx: number): string {
  if (loIdx === 0 && hiIdx === LAST) return 'Any price'
  if (loIdx === 0) return `Under ${formatStop(STOPS[hiIdx])}`
  if (hiIdx === LAST) return `${formatStop(STOPS[loIdx])}+`
  return `${formatStop(STOPS[loIdx])} – ${formatStop(STOPS[hiIdx])}`
}

/** Nearest stop index for a rupee value — used to restore state from a URL. */
export function indexOfStop(n: number, fallback: number): number {
  if (!Number.isFinite(n)) return LAST
  const i = STOPS.findIndex(s => s >= n)
  return i === -1 ? LAST : i < 0 ? fallback : i
}

interface Props {
  value: PriceRange | null
  /** null means "no price filter" — emitted when the full range is selected. */
  onChange: (next: PriceRange | null) => void
}

/**
 * Two-thumb price slider.
 *
 * Built from two overlaid native range inputs rather than a custom drag
 * surface: keyboard support, touch handling and screen-reader semantics come
 * for free, which a div with pointer handlers would all have to reimplement.
 */
export default function PriceRangeSlider({ value, onChange }: Props) {
  const [lo, setLo] = useState(0)
  const [hi, setHi] = useState(LAST)

  // Follow the value from outside — a reset (Clear all, or the × on the pill)
  // but also a range restored from the URL on mount, which would otherwise
  // leave the thumbs at their defaults while the label said otherwise.
  useEffect(() => {
    if (!value) { setLo(0); setHi(LAST); return }
    setLo(indexOfStop(value.min, 0))
    setHi(indexOfStop(value.max, LAST))
  }, [value?.min, value?.max])

  const emit = (nextLo: number, nextHi: number) => {
    const full = nextLo === 0 && nextHi === LAST
    onChange(full ? null : {
      min: STOPS[nextLo],
      // Infinity would break the query, so the open-ended stop becomes a
      // number large enough that nothing is excluded.
      max: Number.isFinite(STOPS[nextHi]) ? STOPS[nextHi] : Number.MAX_SAFE_INTEGER,
      label: labelFor(nextLo, nextHi),
    })
  }

  // Thumbs must not cross — clamp each against the other rather than swapping,
  // which feels like the handle jumped out from under the cursor.
  const changeLo = (v: number) => {
    const next = Math.min(v, hi - 1)
    setLo(next)
    emit(next, hi)
  }
  const changeHi = (v: number) => {
    const next = Math.max(v, lo + 1)
    setHi(next)
    emit(lo, next)
  }

  const pct = (i: number) => (i / LAST) * 100

  return (
    <div>
      {/* Heading, current value and reset all share one line — the value
          already reads as "Under ₹1Cr", so separate end labels under the
          track were redundant rows. */}
      <div className="flex items-baseline gap-3 mb-1.5">
        <span className="text-xs font-semibold text-secondary uppercase tracking-wider">Price</span>
        <span className="text-sm font-semibold text-body">{labelFor(lo, hi)}</span>
        {(lo !== 0 || hi !== LAST) && (
          <button
            type="button"
            onClick={() => { setLo(0); setHi(LAST); onChange(null) }}
            className="ml-auto text-xs font-medium text-secondary hover:text-primary"
          >
            Reset
          </button>
        )}
      </div>

      <div className="relative h-5 select-none">
        {/* Track */}
        <div className="absolute inset-x-0 top-1/2 -translate-y-1/2 h-1.5 rounded-full bg-surface2" />
        {/* Selected span */}
        <div
          className="absolute top-1/2 -translate-y-1/2 h-1.5 rounded-full bg-primary"
          style={{ left: `${pct(lo)}%`, right: `${100 - pct(hi)}%` }}
        />
        <input
          type="range" min={0} max={LAST} step={1} value={lo}
          onChange={e => changeLo(Number(e.target.value))}
          aria-label="Minimum price"
          className="range-dual"
        />
        <input
          type="range" min={0} max={LAST} step={1} value={hi}
          onChange={e => changeHi(Number(e.target.value))}
          aria-label="Maximum price"
          className="range-dual"
        />
      </div>
    </div>
  )
}
