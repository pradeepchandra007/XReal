interface Props {
  /** Diameter in pixels. */
  size?: number
  /** Optional text under the circle. */
  label?: string
  className?: string
}

/**
 * The app's loading circle.
 *
 * Built from a bordered element with one transparent edge rather than an SVG
 * icon — it's the idiom already used in AuthCallback and the map overlay, so
 * every spinner in the app is visually identical and it costs no icon import.
 */
export default function Spinner({ size = 32, label, className = '' }: Props) {
  return (
    <div className={`flex flex-col items-center justify-center gap-3 ${className}`} role="status">
      <div
        className="border-primary border-t-transparent rounded-full animate-spin"
        style={{ width: size, height: size, borderWidth: Math.max(2, Math.round(size / 12)) }}
      />
      {/* The circle is decorative, so screen readers need words — but only
          when there's no visible label, or they'd hear it twice. */}
      {label
        ? <p className="text-secondary text-sm">{label}</p>
        : <span className="sr-only">Loading</span>}
    </div>
  )
}

/** Full-section spinner for page-level loading, with breathing room. */
export function PageSpinner({ label }: { label?: string }) {
  return <Spinner size={40} label={label} className="py-24" />
}
