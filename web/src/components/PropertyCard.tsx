import { useNavigate } from 'react-router-dom'
import { MapPin, Maximize2, Bookmark, BookmarkCheck, TrendingUp } from 'lucide-react'
import { typeLabel } from '../lib/propertyTypes'
import { frameStyle } from '../lib/imagePosition'
import type { Property } from '../types'

const TYPE_COLORS: Record<string, string> = {
  apartment:  '#3ECF8E',
  house:      '#E84393',
  villa:      '#F0B429',
  land:       '#3D9CF5',
  orr_plot:   '#7C5CFF',
  commercial: '#8B5CF6',
}

function formatPrice(price: number, unit: string): string {
  const n = Number(price)
  const base = n >= 10000000 ? `₹${(n / 10000000).toFixed(2).replace(/\.?0+$/, '')}Cr`
             : n >= 100000   ? `₹${(n / 100000).toFixed(2).replace(/\.?0+$/, '')}L`
             : `₹${n.toLocaleString('en-IN')}`
  if (unit === 'sqft') return `${base}/sqft`
  if (unit === 'month') return `${base}/mo`
  return base
}

interface Props {
  property: Property
  isSaved?: boolean
  onToggleSave?: () => void
}

const PLACEHOLDER = 'https://via.placeholder.com/800x500/F0FAF5/3ECF8E?text=No+Image'

export default function PropertyCard({ property, isSaved, onToggleSave }: Props) {
  const navigate = useNavigate()
  const images = property.images?.length ? property.images : [PLACEHOLDER]
  const extra = images.length - 3

  return (
    <div
      onClick={() => navigate(`/property/${property.id}`)}
      className="group bg-white rounded-2xl overflow-hidden border border-border hover:border-primary/40 hover:shadow-lg hover:shadow-primary/10 transition-all cursor-pointer hover:-translate-y-0.5"
      style={{ boxShadow: '0 2px 12px rgba(136,150,192,0.08)' }}
    >
      {/* Image grid */}
      <div className="h-28 relative overflow-hidden">
        {images.length === 1 ? (
          <img src={images[0]} alt={property.title} className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500" style={frameStyle(property.image_positions, images[0])} />
        ) : (
          <div className="flex h-full gap-0.5">
            <div className="flex-[2] h-full overflow-hidden">
              <img src={images[0]} alt="" className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500" style={frameStyle(property.image_positions, images[0])} />
            </div>
            <div className="flex-1 flex flex-col gap-0.5">
              <div className="flex-1 w-full overflow-hidden">
                <img src={images[1] ?? PLACEHOLDER} alt="" className="w-full h-full object-cover" style={frameStyle(property.image_positions, images[1])} />
              </div>
              <div className="flex-1 relative overflow-hidden">
                <img src={images[2] ?? PLACEHOLDER} alt="" className="w-full h-full object-cover" style={frameStyle(property.image_positions, images[2])} />
                {extra > 0 && (
                  <div className="absolute inset-0 bg-black/50 flex items-center justify-center">
                    <span className="text-white font-bold text-lg">+{extra}</span>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Sold/Leased overlay */}
        {(property.status === 'sold' || property.status === 'leased') && (
          <div className="absolute inset-0 bg-black/50 flex items-center justify-center">
            <span className={`px-4 py-2 rounded-lg text-white font-black text-xl tracking-widest rotate-[-12deg] ${property.status === 'sold' ? 'bg-red-500' : 'bg-purple-600'}`}>
              {property.status.toUpperCase()}
            </span>
          </div>
        )}

        {/* Badges */}
        <div className="absolute top-3 left-3 flex gap-2">
          <span className="text-white text-[10px] font-black px-2 py-1 rounded-md uppercase tracking-wide"
            style={{ backgroundColor: TYPE_COLORS[property.type] ?? '#3ECF8E' }}>
            {typeLabel(property.type)}
          </span>
          <span className={`text-white text-[10px] font-black px-2 py-1 rounded-md uppercase tracking-wide`}
            style={{ backgroundColor: property.listing_type === 'lease' ? '#C9A84C' : '#3ECF8E' }}>
            {property.listing_type === 'sale' ? 'Sale' : 'Lease'}
          </span>

          {/* Boosted listings are paid/manual placement, so they're labelled.
              Unlabelled promotion is what people object to, and it costs
              nothing to be straight about it. */}
          {!!property.priority && property.priority > 0 && (
            <span
              className="flex items-center bg-white/95 text-[#2F7FE0] px-1.5 py-1 rounded-md"
              title="Promoted listing"
              aria-label="Promoted listing"
            >
              <TrendingUp size={12} strokeWidth={3} />
            </span>
          )}
        </div>

        {/* Save button */}
        {onToggleSave && (
          <button
            onClick={e => { e.stopPropagation(); onToggleSave() }}
            className="absolute top-2 right-2 p-2 rounded-full bg-white/80 hover:bg-white transition-colors shadow-sm"
          >
            {isSaved
              ? <BookmarkCheck size={16} className="text-primary" />
              : <Bookmark size={16} className="text-secondary" />}
          </button>
        )}
      </div>

      {/* Info */}
      <div className="px-3 pt-2 pb-2.5">
        <p className="text-primary font-black text-base mb-0.5">{formatPrice(property.price, property.price_unit)}</p>
        <p className="text-body font-semibold text-sm mb-1 truncate">{property.title}</p>
        <div className="flex items-center gap-1 text-muted text-xs mb-1.5">
          <MapPin size={11} />
          <span className="truncate">{property.city}, {property.state}</span>
        </div>
        <div className="flex items-center justify-between gap-2">
          <span className="flex items-center gap-1 bg-surface2 rounded-full px-2.5 py-0.5 text-xs text-secondary">
            <Maximize2 size={10} />
            {Number(property.size).toLocaleString()} sqft
          </span>

          {/* Brand new vs resale — distinct colours so it's scannable down a
              column of cards rather than needing to be read */}
          {property.property_condition && (
            <span
              className={`text-[10px] font-bold uppercase tracking-wide px-2.5 py-1 rounded-md border ${
                property.property_condition === 'new'
                  ? 'bg-primary/10 text-primaryDk border-primary/30'
                  : 'bg-amber-50 text-amber-700 border-amber-200'
              }`}
            >
              {property.property_condition === 'new' ? 'Brand New' : 'Resale'}
            </span>
          )}
        </div>
      </div>
    </div>
  )
}
