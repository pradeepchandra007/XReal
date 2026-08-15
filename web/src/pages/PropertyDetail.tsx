import { useEffect, useRef, useState } from 'react'
import { TILE_URL, TILE_OPTIONS } from '../lib/tiles'
import { useParams, useNavigate } from 'react-router-dom'
import { ArrowLeft, MapPin, Maximize2, Bookmark, BookmarkCheck, X, ChevronLeft, ChevronRight, Phone } from 'lucide-react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { supabase } from '../lib/supabase'
import { isValidPhone, PHONE_ERROR, readLocalPhones, rememberLocalPhone, fetchAccountPhones, isPhoneVerified } from '../lib/phone'
import { FIREBASE_ENABLED } from '../lib/firebase'
import PhoneVerifyModal from '../components/PhoneVerifyModal'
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

  return <div ref={containerRef} style={{ height: 260, zIndex: 0 }} className="w-full rounded-xl overflow-hidden" />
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
  const [form, setForm] = useState({ phone: '', message: '' })
  const [sending, setSending] = useState(false)
  // Non-null while the verification modal is open, holding the number being verified
  const [pendingVerify, setPendingVerify] = useState<string | null>(null)
  const [sent, setSent] = useState(false)
  const [calling, setCalling] = useState(false)
  const [recentPhones, setRecentPhones] = useState<string[]>([])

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

  // Numbers this visitor has given before — offered as one-tap suggestions.
  // Signed-in users see only their own account's numbers; signed-out visitors
  // see this device's history. Never mixed: on a shared device that would show
  // one person their predecessor's number.
  useEffect(() => {
    let cancelled = false
    if (!user) { setRecentPhones(readLocalPhones().slice(0, 3)); return }
    fetchAccountPhones(user.id).then(phones => { if (!cancelled) setRecentPhones(phones) })
    return () => { cancelled = true }
  }, [user])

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

  // Only the assigned agent's number — no fallback. If there's no agent (or
  // they have no number on file) the Call button is hidden entirely.
  const callNumber = (property as any)?.agent_phone || null

  const handleCall = async () => {
    if (!id || !callNumber || calling) return
    setCalling(true)

    const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL as string
    const SUPABASE_ANON_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY as string

    // Race the insert against a short timeout so a slow/broken network can never
    // block the user from actually placing the call — but in the normal case,
    // this waits for the log to finish before opening the dialer, as requested.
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

    const timeout = new Promise(resolve => setTimeout(resolve, 2500))

    try {
      await Promise.race([logInsert, timeout])
    } catch (err) {
      console.error('Call log failed:', err)
    }

    setCalling(false)
    window.location.href = `tel:${callNumber}`
  }

  const sendInquiry = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!id) return
    if (!form.phone.trim()) {
      alert('Please enter your phone number so the owner can contact you.')
      return
    }
    if (!isValidPhone(form.phone)) {
      alert(PHONE_ERROR)
      return
    }
    setSending(true)
    const phone = form.phone.trim()

    // Numbers verified before — by this visitor or anyone else — skip the OTP.
    // Each verification is billed, so this check is what keeps the cost down.
    if (FIREBASE_ENABLED && !(await isPhoneVerified(phone))) {
      setSending(false)
      setPendingVerify(phone)
      return
    }

    await submitInquiry(phone)
  }

  /** The actual insert, reached either directly or after verification. */
  const submitInquiry = async (phone: string) => {
    setSending(true)
    const { error } = await supabase.from('inquiries').insert({
      property_id: id, user_id: user?.id ?? null,
      message: form.message, phone, type: 'message',
    })
    setSending(false)
    if (error) { alert(`Failed to send: ${error.message}`); return }
    // Only persist to the device for signed-out visitors — a signed-in user's
    // number is already recoverable from their account history.
    if (!user) rememberLocalPhone(phone)
    setRecentPhones(prev => [phone, ...prev.filter(p => p !== phone)].slice(0, 3))
    setSent(true)
    setForm({ phone: '', message: '' })
  }

  const images = property?.images?.length ? property.images : []

  useEffect(() => {
    if (lightbox === null) return
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight') setLightbox(i => i !== null ? Math.min(i + 1, images.length - 1) : null)
      if (e.key === 'ArrowLeft')  setLightbox(i => i !== null ? Math.max(i - 1, 0) : null)
      if (e.key === 'Escape')     setLightbox(null)
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [lightbox, images.length])

  if (loading) return (
    <div className="max-w-5xl mx-auto px-4 py-16">
      <div className="bg-white rounded-2xl h-96 animate-pulse border border-border mb-6" />
      <div className="bg-white rounded-2xl h-48 animate-pulse border border-border" />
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
          <div className="flex-[2] relative group" onClick={() => setLightbox(0)}>
            <img src={images[0]} alt={property.title} className="w-full h-full object-cover group-hover:brightness-95 transition-all" />
          </div>
          {images.length > 1 && (
            <div className="flex-1 flex flex-col gap-1">
              {images.slice(1, 3).map((img, i) => (
                <div key={i} className="flex-1 relative group" onClick={() => setLightbox(i + 1)}>
                  <img src={img} alt="" className="w-full h-full object-cover group-hover:brightness-95 transition-all" />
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
              <button onClick={toggleSave}
                className={`p-3 rounded-xl border transition-colors ${isSaved ? 'bg-primary/10 border-primary text-primary' : 'border-border text-secondary hover:text-body'}`}>
                {isSaved ? <BookmarkCheck size={20} /> : <Bookmark size={20} />}
              </button>
            </div>
            <div className="flex items-center gap-2 text-secondary text-sm mb-4">
              <MapPin size={14} className="text-muted" />
              <span>{property.address}, {property.city}, {property.state} {property.zip}</span>
            </div>
            <div className="flex flex-wrap gap-2">
              <span className="bg-primary/10 text-primaryDk text-xs font-bold px-3 py-1.5 rounded-lg uppercase">{property.type}</span>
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
                Shaded area shows the approximate location. Exact address is shared after you contact the owner.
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
                    <img src={img} alt="" className="w-full h-full object-cover" />
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Right */}
        <div className="space-y-4">
          {/* Call agent */}
          {callNumber && (
            <button type="button" onClick={handleCall} disabled={calling}
              className="w-full flex items-center justify-center gap-2 bg-primary hover:bg-primaryDk disabled:opacity-70 text-white rounded-2xl py-3.5 text-sm font-semibold shadow-sm transition-colors">
              <Phone size={16} /> {calling ? 'Connecting…' : 'Call'}
            </button>
          )}

          {/* Inquiry form */}
          <div className="bg-white border border-border rounded-2xl p-5 shadow-sm">
            <h3 className="text-body font-bold mb-4">Send an Inquiry</h3>
            {sent ? (
              <div className="text-center py-6">
                <p className="text-primary font-semibold mb-1">Message sent! ✓</p>
                <p className="text-secondary text-sm">The owner will get back to you soon.</p>
                <button onClick={() => setSent(false)} className="mt-3 text-primary text-sm font-medium">Send another</button>
              </div>
            ) : (
              <form onSubmit={sendInquiry} className="space-y-3">
                <div>
                  <input value={form.phone} onChange={e => setForm(f => ({ ...f, phone: e.target.value }))} placeholder="10-digit mobile number *" type="tel" inputMode="numeric" maxLength={15} required className="h-10 text-sm" />
                  {recentPhones.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 mt-2">
                      {recentPhones.map(p => (
                        <button
                          key={p}
                          type="button"
                          onClick={() => setForm(f => ({ ...f, phone: p }))}
                          className={`text-xs px-2.5 py-1 rounded-full border transition-colors ${
                            form.phone === p
                              ? 'bg-primary/10 border-primary text-primaryDk font-semibold'
                              : 'border-border text-secondary hover:border-primary/40 hover:text-body'
                          }`}
                        >
                          {p}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
                <textarea value={form.message} onChange={e => setForm(f => ({ ...f, message: e.target.value }))}
                  placeholder="I'm interested in this property..." rows={4} required className="resize-none text-sm" />
                <button type="submit" disabled={sending}
                  className="w-full bg-primary hover:bg-primaryDk disabled:opacity-60 text-white py-2.5 rounded-xl font-semibold text-sm transition-colors">
                  {sending ? 'Sending…' : 'Send Message'}
                </button>
              </form>
            )}
          </div>
        </div>
      </div>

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

      {/* Shown only for numbers we've never seen verified. On success the
          inquiry submits straight away — the person doesn't press send twice. */}
      {pendingVerify && (
        <PhoneVerifyModal
          phone={pendingVerify}
          userId={user?.id ?? null}
          onVerified={() => { const p = pendingVerify; setPendingVerify(null); submitInquiry(p) }}
          onCancel={() => setPendingVerify(null)}
        />
      )}
    </div>
  )
}
