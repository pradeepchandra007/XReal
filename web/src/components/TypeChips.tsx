import { Briefcase, Building, House, Landmark, LayoutGrid, Map as MapIcon, Trees } from 'lucide-react'

/**
 * The property-type chip row, shared by Home and Listings so the two can't
 * drift apart when a type is added.
 *
 * `Map as MapIcon` because the bare name shadows the global Map constructor.
 */
export const TYPE_CHIPS = [
  { value: 'apartment',  label: 'Apartments',       icon: Building,  color: '#3ECF8E' },
  { value: 'house',      label: 'Houses',           icon: House,     color: '#E84393' },
  { value: 'orr_plot',   label: 'Plots around ORR', icon: MapIcon,   color: '#7C5CFF' },
  { value: 'villa',      label: 'Villas',           icon: Landmark,  color: '#F0B429' },
  { value: 'land',       label: 'Land',             icon: Trees,     color: '#3D9CF5' },
  { value: 'commercial', label: 'Commercial',       icon: Briefcase, color: '#8B5CF6' },
]

const ALL = { value: 'all', label: 'All', icon: LayoutGrid, color: '#3ECF8E' }

interface Props {
  /** Types currently active. Empty means "All". */
  selected: string[]
  /**
   * Called with the clicked type, or null for the All chip. The caller decides
   * whether that replaces the selection or toggles within it — Home is
   * single-select, Listings is multi.
   */
  onSelect: (value: string | null) => void
  className?: string
}

export default function TypeChips({ selected, onSelect, className = '' }: Props) {
  const noneSelected = selected.length === 0

  return (
    <div className={`flex items-center gap-2 overflow-x-auto no-scrollbar ${className}`}>
      {[ALL, ...TYPE_CHIPS].map(({ value, label, icon: Icon, color }) => {
        const isAll = value === 'all'
        const active = isAll ? noneSelected : selected.includes(value)
        return (
          <button
            key={value}
            onClick={() => onSelect(isAll ? null : value)}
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
  )
}
