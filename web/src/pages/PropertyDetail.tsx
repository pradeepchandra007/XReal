import { useEffect, useRef, useState } from 'react'
import { TILE_URL, TILE_OPTIONS } from '../lib/tiles'
import { useParams, useNavigate } from 'react-router-dom'
import { ArrowLeft, MapPin, Maximize2, Bookmark, BookmarkCheck, X, ChevronLeft, ChevronRight, Phone, ExternalLink, Share2, Check } from 'lucide-react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { supabase } from '../lib/supabase'
import { PageSpinner } from '../components/Spinner'
import { typeLabel } from '../lib/propertyTypes'
import { frameStyle } from '../lib/imagePosition'
import { openWhatsApp } from '../lib/whatsapp'
import WhatsAppIcon from '../components/WhatsAppIcon'
import { useAuth } from '../context/AuthContext'
import type { Property } from '../types'

// Fix Leaflet marker icons broken by Vite
delete (L.Icon.Default.prototype as any)._getIconUrl
L.Icon.Default.mergeOptions({
  iconRetinaUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/images/marker-icon-2x.png',
  iconUrl:       'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/images/marker-icon.png',
  shadowUrl:     'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/images/marker-shadow.png',
})

// Jitter the coordinates deterministically (based on lat/lng) so the same
// listing always fuzzes to the same spot, but the true point isn't revealed.
function fuzzyCenter(lat: number, lng: number): [number, number] {
  const seed = Math.abs(Math.sin(lat * 12.9898 + lng * 78.233) * 43758.5453) % 1
  const seed2 = Math.abs(Math.sin(lat * 45.164 + lng * 21.317) * 21563.231) % 1
  const angle = seed * Math.PI * 2
  const dist = 0.0015 + seed2 * 0.0015 // roughly 150-300m offset
  return [lat + Math.cos(angle) * dist, lng + Math.sin(angle) * dist]
}

function LocationMap({ lat, lng }: { lat: number; lng: number }) {
  const containerRef = useRef<HTMLDivElement>(null)
  const mapRef = useRef<L.Map | null>(null)

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return
    const [flat, flng] = fuzzyCenter(lat, lng)
    const map = L.map(containerRef.current, {
      scrollWheelZoom: false,
      zoomControl: true,
      // On touch devices a drag over the map panned it instead of scrolling
      // the page, trapping the reader mid-listing. The zoom buttons still
      // work, which is all this approximate-area map really needs.
      dragging: !L.Browser.mobile,
      touchZoom: !L.Browser.mobile,
    }).setView([flat, flng], 14)
    L.tileLayer(TILE_URL, TILE_OPTIONS).addTo(map)
    // Approximate area only — no exact pin, to protect the owner's privacy until contacted
    L.circle([flat, flng], {
      radius: 400,
      color: '#2E7D5B',
      weight: 1.5,
      fillColor: '#2E7D5B',
      fillOpacity: 0.15,
    }).addTo(map)
    mapRef.current = map
    return () => { map.remove(); mapRef.current = null }
  }, [lat, lng])

  // Deliberately the fuzzed centre, not the real coordinates — handing the
  // exact address to Google Maps would undo the privacy the circle provides.
  const [flat, flng] = fuzzyCenter(lat, lng)

  return (
    <div>
      <div ref={containerRef} style={{ height: 260, zIndex: 0 }} className="w-full rounded-xl overflow-hidden" />
      <a
        href={`https://www.google.com/maps/search/?api=1&query=${flat},${flng}`}
        target="_blank"
        rel="noopener noreferrer"
        className="inline-flex items-center gap-1.5 mt-3 text-primary hover:text-primaryDk text-sm font-semibold"
      >
        <ExternalLink size={14} /> Open in Google Maps
      </a>
    </div>
  )
}

const AMENITY_ICONS: Record<string, string> = {
  pool: '🏊', gym: '🏋️', parking: '🅿️', garden: '🌿', security: '🔒',
  lift: '🛗', wifi: '📶', ac: '❄️', power: '⚡', water: '💧', default: '✓',
}
function amenityIcon(name: string) {
  const n = name.toLowerCase()
  return Object.entries(AMENITY_ICONS).find(([k]) => n.includes(k))?.[1] ?? AMENITY_ICONS.default
}
function formatPrice(price: number, unit: string) {
  const n = Number(price)
  const base = n >= 10000000 ? `₹${(n / 10000000).toFixed(2).replace(/\.?0+$/, '')}Cr`
             : n >= 100000   ? `₹${(n / 100000).toFixed(2).replace(/\.?0+$/, '')}L`
             : `₹${n.toLocaleString('en-IN')}`
  if (unit === 'sqft') return `${base}/sqft`
  if (unit === 'month') return `${base}/mo`
  return base
}

export default function PropertyDetail() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const { user } = useAuth()
  const [property, setProperty] = useState<Property | null>(null)
  const [loading, setLoading] = useState(true)
  const [isSaved, setIsSaved] = useState(false)
  const [lightbox, setLightbox] = useState<number | null>(null)
  // Clicking a photo opens the full gallery first; the lightbox is a second
  // step from there. Two layers, so closing the lightbox returns to the
  // gallery rather than dumping you back on the page.
  const [gallery, setGallery] = useState(false)
  const [calling, setCalling] = useState(false)
  const [showContact, setShowContact] = useState(false)
  const [agentName, setAgentName] = useState<string | null>(null)
  const callLogged = useRef(false)
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    if (!id) return
    supabase.from('properties').select('*').eq('id', id).single()
      .then(({ data }) => { setProperty(data as Property); setLoading(false) })
    if (user) {
      supabase.from('saved_properties').select('property_id').eq('user_id', user.id).eq('property_id', id).maybeSingle()
        .then(({ data, error }) => { if (error) console.error('Saved check failed:', error); setIsSaved(!!data) })
      // Log this view for the admin's "recently visited" panel and view-count stats
      // (re-viewing bumps the timestamp and increments view_count via the RPC)
      supabase.rpc('log_property_view', { p_property_id: id })
        .then(({ error }) => { if (error) console.error('View log failed:', error) })
    }
  }, [id, user])

  // Whoever posted the listing is the agent shown in the contact card.
  // profiles is publicly selectable, so this works for signed-out visitors too.
  useEffect(() => {
    const ownerId = (property as any)?.user_id
    if (!ownerId) return
    supabase.from('profiles').select('name').eq('id', ownerId).maybeSingle()
      .then(({ data, error }) => {
        if (error) return console.error('Agent lookup failed:', error)
        setAgentName(data?.name ?? null)
      })
  }, [(property as any)?.user_id])


  const toggleSave = async () => {
    if (!user || !id) return navigate('/auth')
    if (isSaved) {
      const { error } = await supabase.from('saved_properties').delete().eq('user_id', user.id).eq('property_id', id)
      if (error) return console.error('Unsave failed:', error)
    } else {
      const { error } = await supabase.from('saved_properties').upsert({ user_id: user.id, property_id: id }, { onConflict: 'user_id,property_id' })
      if (error) return console.error('Save failed:', error)
    }
    setIsSaved(s => !s)
  }

  /**
   * Share, matching the app's share sheet where the browser supports it.
   *
   * navigator.share only exists on mobile browsers and requires HTTPS, so
   * desktop falls through to copying the link — which is what people do with
   * a listing URL anyway.
   */
  const share = async () => {
    if (!property) return
    const url = `${window.location.origin}/property/${property.id}`
    const text = `🏢 ${property.title}\n📍 ${property.address}, ${property.city}, ${property.state}\n💰 ${formatPrice(property.price, property.price_unit)}\n\n${url}`

    if (navigator.share) {
      try {
        await navigator.share({ title: property.title, text, url })
        return
      } catch (err) {
        // Dismissing the sheet rejects with AbortError. That's a decision, not
        // a failure — falling through would copy a link they chose not to send.
        if ((err as Error)?.name === 'AbortError') return
        // Anything else means share isn't usable here; copying is the fallback.
      }
    }
    try {
      await navigator.clipboard.writeText(url)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      // clipboard needs a secure context; prompt is the universal fallback
      window.prompt('Copy this link', url)
    }
  }

  // Only the assigned agent's number — no fallback. If there's no agent (or
  // they have no number on file) the Call button is hidden entirely.
  const callNumber = (property as any)?.agent_phone || null

  // Showing the number rather than dialling straight away: on desktop a tel:
  // link does nothing useful, and the agent's name and number are what the
  // visitor actually wants to see before committing to a call.
  const handleCall = async () => {
    if (!id || !callNumber || calling) return
    setShowContact(true)
    // Opening a modal is a cheaper action than dialling, so guard against one
    // visitor reopening it and inflating the call count with duplicate rows.
    if (callLogged.current) return
    callLogged.current = true
    setCalling(true)

    const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL as string
    const SUPABASE_ANON_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY as string

    // Raw fetch rather than supabase-js: this path needs the response body on
    // failure, which the client swallows.
    const logInsert = fetch(`${SUPABASE_URL}/rest/v1/inquiries`, {
      method: 'POST',
      headers: {
        'apikey': SUPABASE_ANON_KEY,
        'Authorization': `Bearer ${SUPABASE_ANON_KEY}`,
        'Content-Type': 'application/json',
        'Prefer': 'return=minimal',
      },
      body: JSON.stringify({
        property_id: id, user_id: user?.id ?? null,
        message: 'Tapped "Call" on listing', type: 'call',
      }),
    }).then(res => {
      if (!res.ok) return res.text().then(t => { throw new Error(`${res.status}: ${t}`) })
    })

    // TEMP DEBUG: surface the real failure reason on-screen since mobile has no console access.
    // Remove this .catch once the root cause is confirmed fixed.
    logInsert.catch(err => alert(`Call log error: ${err.message}`))

    // No longer racing a navigation — the modal is already open, so the log
    // can finish in its own time.
    try {
      await logInsert
    } catch (err) {
      console.error('Call log failed:', err)
    }

    setCalling(false)
  }


  const images = property?.images?.length ? property.images : []

  useEffect(() => {
    if (lightbox === null) return
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight') setLightbox(i => i !== null ? Math.min(i + 1, images.length - 1) : null)
      if (e.key === 'ArrowLeft')  setLightbox(i => i !== null ? Math.max(i - 1, 0) : null)
      // Escape peels back one layer at a time rather than closing everything
      if (e.key === 'Escape')     setLightbox(null)
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [lightbox, images.length])

  useEffect(() => {
    if (!gallery || lightbox !== null) return
    const handler = (e: KeyboardEvent) => { if (e.key === 'Escape') setGallery(false) }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [gallery, lightbox])

  // Both overlays scroll their own content, so the page behind them shouldn't
  useEffect(() => {
    if (!gallery && lightbox === null) return
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => { document.body.style.overflow = prev }
  }, [gallery, lightbox])

  if (loading) return (
    <div className="max-w-5xl mx-auto px-4 py-16">
      <PageSpinner />
    </div>
  )
  if (!property) return <div className="text-center py-24 text-secondary">Property not found.</div>

  return (
    <div className="max-w-5xl mx-auto px-4 py-8">
      <button onClick={() => navigate(-1)} className="flex items-center gap-2 text-secondary hover:text-body text-sm mb-6 transition-colors">
        <ArrowLeft size={16} /> Back to listings
      </button>

      {/* Image gallery */}
      {images.length > 0 && (
        <div className="mb-8 rounded-2xl overflow-hidden h-96 flex gap-1 cursor-pointer shadow-sm">
          <div className="flex-[2] relative group overflow-hidden" onClick={() => setGallery(true)}>
            <img src={images[0]} alt={property.title} className="w-full h-full object-cover group-hover:brightness-95 transition-all" style={frameStyle(property.image_positions, images[0])} />
          </div>
          {images.length > 1 && (
            <div className="flex-1 flex flex-col gap-1">
              {images.slice(1, 3).map((img, i) => (
                <div key={i} className="flex-1 relative group overflow-hidden" onClick={() => setGallery(true)}>
                  <img src={img} alt="" className="w-full h-full object-cover group-hover:brightness-95 transition-all" style={frameStyle(property.image_positions, img)} />
                  {i === 1 && images.length > 3 && (
                    <div className="absolute inset-0 bg-black/40 flex items-center justify-center group-hover:bg-black/50 transition-colors">
                      <span className="text-white font-bold text-xl">+{images.length - 3} more</span>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        {/* Left */}
        <div className="lg:col-span-2 space-y-5">
          {/* Title & price */}
          <div className="bg-white border border-border rounded-2xl p-6 shadow-sm">
            <div className="flex items-start justify-between gap-4 mb-4">
              <div>
                <p className="text-3xl font-black text-primary mb-1">{formatPrice(property.price, property.price_unit)}</p>
                <h1 className="text-xl font-bold text-body">{property.title}</h1>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  onClick={share}
                  title={copied ? 'Link copied' : 'Share this listing'}
                  aria-label="Share this listing"
                  className={`p-3 rounded-xl border transition-colors ${
                    copied ? 'bg-primary/10 border-primary text-primary' : 'border-border text-secondary hover:text-body'
                  }`}
                >
                  {copied ? <Check size={20} /> : <Share2 size={20} />}
                </button>
                <button onClick={toggleSave}
                  className={`p-3 rounded-xl border transition-colors ${isSaved ? 'bg-primary/10 border-primary text-primary' : 'border-border text-secondary hover:text-body'}`}>
                  {isSaved ? <BookmarkCheck size={20} /> : <Bookmark size={20} />}
                </button>
              </div>
            </div>
            <div className="flex items-center gap-2 text-secondary text-sm mb-4">
              <MapPin size={14} className="text-muted" />
              <span>{property.address}, {property.city}, {property.state} {property.zip}</span>
            </div>
            <div className="flex flex-wrap gap-2">
              <span className="bg-primary/10 text-primaryDk text-xs font-bold px-3 py-1.5 rounded-lg uppercase">{typeLabel(property.type)}</span>
              <span className="bg-surface2 text-secondary text-xs font-bold px-3 py-1.5 rounded-lg uppercase">For {property.listing_type}</span>
              <span className="flex items-center gap-1 bg-surface2 text-secondary text-xs px-3 py-1.5 rounded-lg">
                <Maximize2 size={11} /> {Number(property.size).toLocaleString()} sqft
              </span>
              {property.bhk && (
                <span className="bg-surface2 text-secondary text-xs font-bold px-3 py-1.5 rounded-lg uppercase">{property.bhk}</span>
              )}
              {/* Same colours as the listing card so the two read as one system */}
              {property.property_condition && (
                <span className={`text-xs font-bold px-3 py-1.5 rounded-lg uppercase border ${
                  property.property_condition === 'new'
                    ? 'bg-primary/10 text-primaryDk border-primary/30'
                    : 'bg-amber-50 text-amber-700 border-amber-200'
                }`}>
                  {property.property_condition === 'new' ? 'Brand New' : 'Resale'}
                </span>
              )}
              {property.status !== 'active' && (
                <span className={`text-xs font-bold px-3 py-1.5 rounded-lg uppercase ${property.status === 'sold' ? 'bg-red-50 text-red-500' : 'bg-purple-50 text-purple-600'}`}>
                  {property.status}
                </span>
              )}
            </div>
          </div>

          {/* Description */}
          {property.description && (
            <div className="bg-white border border-border rounded-2xl p-6 shadow-sm">
              <h2 className="text-body font-bold mb-3">About this property</h2>
              <p className="text-secondary text-sm leading-relaxed whitespace-pre-line">{property.description}</p>
            </div>
          )}

          {/* Amenities */}
          {property.features?.length > 0 && (
            <div className="bg-white border border-border rounded-2xl p-6 shadow-sm">
              <h2 className="text-body font-bold mb-4">Amenities</h2>
              <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
                {property.features.map((f, i) => (
                  <div key={i} className="flex items-center gap-2 bg-surface2 rounded-xl px-3 py-2.5">
                    <span className="text-base">{amenityIcon(f)}</span>
                    <span className="text-sm text-secondary capitalize">{f}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Location map */}
          {!!(property.latitude && property.longitude) && (
            <div className="bg-white border border-border rounded-2xl p-6 shadow-sm">
              <h2 className="text-body font-bold mb-4">Location</h2>
              <LocationMap lat={property.latitude} lng={property.longitude} />
              <p className="text-center text-xs text-muted mt-3">
                Shaded area shows the approximate location. Exact address is shared after you contact Sonthillu.
              </p>
            </div>
          )}

          {/* All photos */}
          {images.length > 3 && (
            <div className="bg-white border border-border rounded-2xl p-6 shadow-sm">
              <h2 className="text-body font-bold mb-4">All Photos ({images.length})</h2>
              <div className="grid grid-cols-4 gap-2">
                {images.map((img, i) => (
                  <div key={i} className="aspect-square rounded-lg overflow-hidden cursor-pointer hover:opacity-80 transition-opacity"
                    onClick={() => setLightbox(i)}>
                    <img src={img} alt="" className="w-full h-full object-cover" style={frameStyle(property.image_positions, img)} />
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Right */}
        <div className="space-y-4">
          {/* Call agent. Metrics and colour deliberately match Register
              Interest below — the two contact actions read as one pair. */}
          {callNumber && (
            // px-5 mirrors the card's padding below, so this button renders at
            // exactly the same width as Register Interest inside it.
            <div className="px-5">
              <button type="button" onClick={handleCall}
                className="w-full flex items-center justify-center gap-2 bg-[#25D366] hover:bg-[#1FB855] text-white py-3 rounded-xl font-bold text-sm shadow-sm transition-colors">
                <Phone size={16} /> Call
              </button>
            </div>
          )}

          {/* Register interest — replaces the old inquiry form.
              WhatsApp needs no OTP: the message arrives from the sender's real
              number, which is the verification a form could never give us. */}
          <div className="bg-white border border-border rounded-2xl p-5 shadow-sm">
            <h3 className="text-body font-bold">Interested in this property?</h3>
            <p className="text-secondary text-sm mt-1">
              Message the agent on WhatsApp — the listing details are filled in for you.
            </p>

            <button
              type="button"
              onClick={() => property && openWhatsApp(property, user?.id ?? null)}
              className="w-full mt-4 flex items-center justify-center gap-2 bg-[#25D366] hover:bg-[#1FB855] text-white py-3 rounded-xl font-bold text-sm transition-colors shadow-sm"
            >
              <WhatsAppIcon size={17} />
              Register Interest
            </button>

            <p className="text-muted text-[11px] mt-3 text-center">
              Opens WhatsApp with your message ready to send.
            </p>
          </div>
        </div>
      </div>

      {/* Contact card — shown instead of dialling straight away */}
      {showContact && callNumber && (
        <div
          className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4"
          onClick={() => setShowContact(false)}
          role="dialog"
          aria-modal="true"
          aria-label="Contact us"
        >
          <div
            className="bg-white rounded-2xl shadow-xl w-full max-w-sm relative p-7"
            onClick={e => e.stopPropagation()}
          >
            <button
              onClick={() => setShowContact(false)}
              aria-label="Close"
              className="absolute top-4 right-4 text-secondary hover:text-body p-1 rounded-lg hover:bg-surface2 transition-colors"
            >
              <X size={22} />
            </button>

            <h3 className="text-2xl font-bold text-body text-center">Contact Us</h3>
            <p className="text-secondary text-center mt-4">Sonthillu</p>

            <div className="flex items-center justify-center gap-4 mt-4">
              <span className="w-12 h-12 rounded-full bg-[#25D366]/15 flex items-center justify-center shrink-0">
                <Phone size={22} className="text-[#1FA855]" fill="currentColor" strokeWidth={0} />
              </span>
              {/* A real tel: link — taps to dial on mobile, selectable on desktop */}
              <a
                href={`tel:${callNumber}`}
                className="text-2xl font-bold text-primaryDk hover:underline break-all"
              >
                {callNumber}
              </a>
            </div>

            {agentName && (
              <>
                <div className="border-t border-border mt-6 pt-4 text-center">
                  <span className="text-secondary">Agent: </span>
                  <span className="text-body font-semibold">{agentName}</span>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* Photo gallery — the step between the listing and a single photo.
          Mosaic rather than a uniform grid: every third image spans the full
          width, which keeps a wall of interiors from reading as wallpaper. */}
      {gallery && (
        <div className="fixed inset-0 bg-white z-40 overflow-y-auto">
          <div className="sticky top-0 bg-white/95 backdrop-blur border-b border-border z-10">
            <div className="max-w-5xl mx-auto px-4 h-14 flex items-center justify-between">
              <div className="min-w-0">
                <p className="text-body font-bold text-sm truncate">{property.title}</p>
                <p className="text-muted text-xs">{images.length} photos</p>
              </div>
              <button
                onClick={() => setGallery(false)}
                aria-label="Close gallery"
                className="p-2 rounded-lg hover:bg-surface2 text-secondary hover:text-body transition-colors shrink-0"
              >
                <X size={20} />
              </button>
            </div>
          </div>

          {/* Three columns on desktop so several photos are visible at once —
              at two columns the lead image filled the viewport and everything
              else was below the fold. Only the first gets extra width. */}
          <div className="max-w-5xl mx-auto px-4 py-4 grid grid-cols-2 md:grid-cols-3 gap-3">
            {images.map((img, i) => (
              <button
                key={i}
                onClick={() => setLightbox(i)}
                className={`relative group overflow-hidden rounded-xl bg-surface2 ${
                  i === 0 ? 'col-span-2 aspect-[16/9]' : 'aspect-[4/3]'
                }`}
              >
                <img
                  src={img}
                  alt={`${property.title} — photo ${i + 1}`}
                  loading="lazy"
                  className="w-full h-full object-cover group-hover:brightness-95 transition-all"
                  style={frameStyle(property.image_positions, img)}
                />
              </button>
            ))}
          </div>

          {/* Contact bar, pinned so the agent is reachable while browsing —
              the gallery is where people spend the most time on a listing. */}
          <div className="sticky bottom-0 bg-white/95 backdrop-blur border-t border-border">
            <div className="max-w-5xl mx-auto px-4 py-3 flex items-center gap-3">
              <div className="min-w-0 flex-1">
                <p className="text-body font-semibold text-sm truncate">{agentName ?? 'Sonthillu'}</p>
                <p className="text-muted text-xs truncate">{formatPrice(property.price, property.price_unit)}</p>
              </div>
              {callNumber && (
                <button
                  onClick={handleCall}
                  className="flex items-center justify-center gap-2 bg-[#25D366] hover:bg-[#1FB855] text-white px-4 py-2 rounded-xl font-bold text-sm transition-colors shrink-0"
                >
                  <Phone size={15} /> Call
                </button>
              )}
              <button
                onClick={() => openWhatsApp(property, user?.id ?? null)}
                className="flex items-center justify-center gap-2 bg-[#25D366] hover:bg-[#1FB855] text-white px-4 py-2 rounded-xl font-bold text-sm transition-colors shrink-0"
              >
                <WhatsAppIcon size={16} />
                <span className="hidden sm:inline">Register Interest</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Lightbox */}
      {lightbox !== null && (
        <div className="fixed inset-0 bg-black/90 z-50 flex items-center justify-center p-4" onClick={() => setLightbox(null)}>
          <button className="absolute top-4 right-4 text-white p-2 hover:bg-white/10 rounded-lg" onClick={() => setLightbox(null)}>
            <X size={24} />
          </button>
          <button className="absolute left-4 top-1/2 -translate-y-1/2 text-white p-2 hover:bg-white/10 rounded-lg disabled:opacity-30"
            disabled={lightbox === 0}
            onClick={e => { e.stopPropagation(); setLightbox(i => Math.max((i ?? 0) - 1, 0)) }}>
            <ChevronLeft size={28} />
          </button>
          <img src={images[lightbox]} alt="" className="max-h-[85vh] max-w-full rounded-xl object-contain" onClick={e => e.stopPropagation()} />
          <button className="absolute right-4 top-1/2 -translate-y-1/2 text-white p-2 hover:bg-white/10 rounded-lg disabled:opacity-30"
            disabled={lightbox === images.length - 1}
            onClick={e => { e.stopPropagation(); setLightbox(i => Math.min((i ?? 0) + 1, images.length - 1)) }}>
            <ChevronRight size={28} />
          </button>
          <p className="absolute bottom-4 left-1/2 -translate-x-1/2 text-white/60 text-sm">{lightbox + 1} / {images.length}</p>
        </div>
      )}

    </div>
  )
}
