/**
 * Sonthillu logo lockup.
 *
 * The house mark is inline SVG (crisp at any size, themeable via props) while
 * the wordmark stays real text rather than paths — it inherits the site's
 * Inter, stays selectable, and screen readers announce the brand name.
 */

interface Props {
  /** Height of the mark in px; the wordmark scales with it. */
  size?: number
  /** Hide the wordmark and show only the house mark (tight spaces, favicons). */
  markOnly?: boolean
  /** Light wordmark for dark backgrounds. */
  inverted?: boolean
  className?: string
}

export function LogoMark({ size = 32 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 1024 1024"
      role="img"
      aria-label="Sonthillu"
      className="shrink-0"
    >
      <defs>
        <linearGradient id="sonthilluBg" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#4ADE9B" />
          <stop offset="55%" stopColor="#3ECF8E" />
          <stop offset="100%" stopColor="#2AA574" />
        </linearGradient>
      </defs>
      {/* rx keeps the squircle consistent wherever it appears in the UI */}
      <rect width="1024" height="1024" rx="232" fill="url(#sonthilluBg)" />
      <path d="M512 232 L836 500 L764 500 L512 292 L260 500 L188 500 Z" fill="#FFFFFF" />
      <path
        d="M276 500 L512 306 L748 500 L748 792 Q748 812 728 812 L296 812 Q276 812 276 792 Z"
        fill="#FFFFFF"
      />
      <path
        d="M512 566 Q596 566 596 656 L596 812 L428 812 L428 656 Q428 566 512 566 Z"
        fill="#2AA574"
      />
      <circle cx="512" cy="668" r="34" fill="#FFFFFF" />
    </svg>
  )
}

export default function Logo({ size = 32, markOnly = false, inverted = false, className = '' }: Props) {
  return (
    <span className={`inline-flex items-center gap-2 ${className}`}>
      <LogoMark size={size} />
      {!markOnly && (
        <span
          className={`font-bold tracking-tight leading-none ${inverted ? 'text-white' : 'text-gray-900'}`}
          // Tied to the mark's height so the lockup keeps its proportions
          style={{ fontSize: size * 0.58 }}
        >
          Sonthillu
        </span>
      )}
    </span>
  )
}
