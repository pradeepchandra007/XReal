import { useEffect, useRef, useState } from 'react'
import { TILE_URL, TILE_OPTIONS } from '../lib/tiles'
import { useNavigate } from 'react-router-dom'
import { MapPin, X, Maximize2, ExternalLink } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { typeLabel } from '../lib/propertyTypes'
import { positionFor } from '../lib/imagePosition'
import type { Property } from '../types'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'

// Fix default marker icons broken by Vite
delete (L.Icon.Default.prototype as any)._getIconUrl
L.Icon.Default.mergeOptions({
  iconRetinaUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/images/marker-icon-2x.png',
  iconUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/images/marker-icon.png',
  shadowUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/images/marker-shadow.png',
})

const TYPE_COLORS: Record<string, string> = {
  apartment:  '#3ECF8E',
  house:      '#E84393',
  villa:      '#F0B429',
  land:       '#3D9CF5',
  orr_plot:   '#7C5CFF',
  commercial: '#8B5CF6',
}

function formatPrice(price: number, unit: string) {
  const fmt = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 })
  const p = fmt.format(price)
  if (unit === 'sqft') return `${p}/sqft`
  if (unit === 'month') return `${p}/mo`
  return p
}

function makeIcon(color: string) {
  return L.divIcon({
    className: '',
    html: `
      <div style="
        width:36px; height:36px; border-radius:50% 50% 50% 0;
        background:${color}; border:3px solid #fff;
        box-shadow:0 2px 8px rgba(0,0,0,0.25);
        transform:rotate(-45deg);
        display:flex; align-items:center; justify-content:center;
      ">
        <div style="transform:rotate(45deg); width:10px; height:10px; background:rgba(255,255,255,0.7); border-radius:50%;"></div>
      </div>`,
    iconSize: [36, 36],
    iconAnchor: [18, 36],
    popupAnchor: [0, -38],
  })
}

export default function MapView() {
  const navigate = useNavigate()
  const mapRef = useRef<HTMLDivElement>(null)
  const mapInstanceRef = useRef<L.Map | null>(null)
  const [properties, setProperties] = useState<Property[]>([])
  const [selected, setSelected] = useState<Property | null>(null)
  const [loading, setLoading] = useState(true)

  // Load properties
  useEffect(() => {
    supabase
      .from('properties')
      .select('*')
      .eq('status', 'active')
      .in('type', ['apartment', 'house', 'villa', 'land', 'orr_plot', 'commercial'])
      .then(({ data }) => {
        setProperties((data ?? []) as Property[])
        setLoading(false)
      })
  }, [])

  // Init map
  useEffect(() => {
    if (!mapRef.current || mapInstanceRef.current) return

    const map = L.map(mapRef.current, {
      center: [17.385, 78.4867], // Hyderabad default
      zoom: 11,
      zoomControl: true,
    })

    L.tileLayer(TILE_URL, TILE_OPTIONS).addTo(map)

    mapInstanceRef.current = map
    return () => { map.remove(); mapInstanceRef.current = null }
  }, [])

  // Add markers when properties load
  useEffect(() => {
    const map = mapInstanceRef.current
    if (!map || properties.length === 0) return

    const markers: L.Marker[] = []
    const valid = properties.filter(p => p.latitude && p.longitude && !(p.latitude === 0 && p.longitude === 0))

    valid.forEach(p => {
      const color = TYPE_COLORS[p.type] ?? '#3ECF8E'
      const marker = L.marker([p.latitude, p.longitude], { icon: makeIcon(color) })
      marker.on('click', () => setSelected(p))
      marker.addTo(map)
      markers.push(marker)
    })

    // Fit bounds to all markers
    if (valid.length > 0) {
      const group = L.featureGroup(markers)
      map.fitBounds(group.getBounds().pad(0.15))
    }

    return () => markers.forEach(m => m.remove())
  }, [properties])

  const withCoords = properties.filter(p => p.latitude && p.longitude && !(p.latitude === 0 && p.longitude === 0))
  const noCoords = properties.length - withCoords.length

  return (
    <div className="flex flex-col" style={{ height: 'calc(100vh - 64px)' }}>
      {/* Top bar */}
      <div className="bg-white border-b border-border px-4 py-3 flex items-center gap-4 shrink-0">
        <div className="flex items-center gap-2">
          <MapPin size={18} className="text-primary" />
          <span className="font-semibold text-body text-sm">
            {loading ? 'Loading…' : `${withCoords.length} properties on map`}
          </span>
        </div>

        {/* Legend */}
        <div className="hidden md:flex items-center gap-4 ml-4">
          {Object.entries(TYPE_COLORS).map(([type, color]) => (
            <div key={type} className="flex items-center gap-1.5">
              <div className="w-3 h-3 rounded-full" style={{ backgroundColor: color }} />
              <span className="text-xs text-secondary">{typeLabel(type)}</span>
            </div>
          ))}
        </div>

        {noCoords > 0 && (
          <span className="ml-auto text-xs text-muted hidden md:block">
            {noCoords} listing{noCoords > 1 ? 's' : ''} without location
          </span>
        )}
      </div>

      {/* Map + selected card */}
      <div className="flex-1 relative">
        <div ref={mapRef} className="w-full h-full" />

        {/* Loading overlay */}
        {loading && (
          <div className="absolute inset-0 bg-white/70 flex items-center justify-center z-10">
            <div className="w-8 h-8 border-2 border-primary border-t-transparent rounded-full animate-spin" />
          </div>
        )}

        {/* Selected property card */}
        {selected && (
          <div className="absolute bottom-6 left-1/2 -translate-x-1/2 w-80 z-[1000]">
            <div className="bg-white rounded-2xl shadow-xl border border-border overflow-hidden">
              {/* Image */}
              <div className="h-36 relative">
                {selected.images?.[0] ? (
                  <img src={selected.images[0]} alt={selected.title} className="w-full h-full object-cover" style={{ objectPosition: positionFor(selected.image_positions, selected.images[0]) }} />
                ) : (
                  <div className="w-full h-full bg-surface2 flex items-center justify-center">
                    <MapPin size={32} className="text-muted" />
                  </div>
                )}
                <div className="absolute top-2 left-2 flex gap-1.5">
                  <span className="text-white text-[9px] font-black px-2 py-0.5 rounded-md uppercase"
                    style={{ backgroundColor: TYPE_COLORS[selected.type] ?? '#3ECF8E' }}>
                    {typeLabel(selected.type)}
                  </span>
                  <span className="text-white text-[9px] font-black px-2 py-0.5 rounded-md uppercase"
                    style={{ backgroundColor: selected.listing_type === 'lease' ? '#C9A84C' : '#3ECF8E' }}>
                    {selected.listing_type === 'sale' ? 'Sale' : 'Lease'}
                  </span>
                </div>
                <button
                  onClick={() => setSelected(null)}
                  className="absolute top-2 right-2 bg-white/80 hover:bg-white rounded-full p-1 transition-colors"
                >
                  <X size={14} className="text-body" />
                </button>
              </div>

              {/* Info */}
              <div className="p-3">
                <p className="text-primary font-black text-lg leading-tight">{formatPrice(selected.price, selected.price_unit)}</p>
                <p className="text-body font-semibold text-sm truncate mt-0.5">{selected.title}</p>
                <div className="flex items-center gap-1 text-muted text-xs mt-1 mb-3">
                  <MapPin size={10} />
                  <span className="truncate">{selected.city}, {selected.state}</span>
                  <span className="ml-auto flex items-center gap-1">
                    <Maximize2 size={10} />
                    {Number(selected.size).toLocaleString()} sqft
                  </span>
                </div>
                <button
                  onClick={() => navigate(`/property/${selected.id}`)}
                  className="w-full flex items-center justify-center gap-2 bg-primary hover:bg-primaryDk text-white py-2 rounded-xl text-sm font-semibold transition-colors"
                >
                  View Property <ExternalLink size={13} />
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
