import { useEffect, useState } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { ArrowLeft, MapPin, Maximize2, Phone, Mail, Bookmark, BookmarkCheck, X, ChevronLeft, ChevronRight } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../context/AuthContext'
import type { Property } from '../types'

const AMENITY_ICONS: Record<string, string> = {
  pool: '🏊', gym: '🏋️', parking: '🅿️', garden: '🌿', security: '🔒',
  lift: '🛗', wifi: '📶', ac: '❄️', power: '⚡', water: '💧', default: '✓',
}
function amenityIcon(name: string) {
  const n = name.toLowerCase()
  return Object.entries(AMENITY_ICONS).find(([k]) => n.includes(k))?.[1] ?? AMENITY_ICONS.default
}
function formatPrice(price: number, unit: string) {
  const fmt = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 })
  const p = fmt.format(price)
  if (unit === 'sqft') return `${p}/sqft`
  if (unit === 'month') return `${p}/mo`
  return p
}

export default function PropertyDetail() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const { user } = useAuth()
  const [property, setProperty] = useState<Property | null>(null)
  const [loading, setLoading] = useState(true)
  const [isSaved, setIsSaved] = useState(false)
  const [lightbox, setLightbox] = useState<number | null>(null)
  const [form, setForm] = useState({ name: '', email: '', phone: '', message: '' })
  const [sending, setSending] = useState(false)
  const [sent, setSent] = useState(false)

  useEffect(() => {
    if (!id) return
    supabase.from('properties').select('*, agent:agents(*)').eq('id', id).single()
      .then(({ data }) => { setProperty(data as Property); setLoading(false) })
    if (user) {
      supabase.from('saved_properties').select('id').eq('user_id', user.id).eq('property_id', id).single()
        .then(({ data }) => setIsSaved(!!data))
    }
  }, [id, user])

  const toggleSave = async () => {
    if (!user || !id) return navigate('/auth')
    if (isSaved) {
      await supabase.from('saved_properties').delete().eq('user_id', user.id).eq('property_id', id)
    } else {
      await supabase.from('saved_properties').upsert({ user_id: user.id, property_id: id })
    }
    setIsSaved(s => !s)
  }

  const sendInquiry = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!id) return
    setSending(true)
    await supabase.from('inquiries').insert({
      property_id: id, user_id: user?.id ?? null,
      agent_id: property?.agent_id ?? null,
      message: form.message, phone: form.phone || null, type: 'message',
    })
    setSending(false); setSent(true)
    setForm({ name: '', email: '', phone: '', message: '' })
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
          {property.agent && (
            <div className="bg-white border border-border rounded-2xl p-5 shadow-sm">
              <p className="text-xs font-semibold text-muted uppercase tracking-wider mb-3">Listed by</p>
              <div className="flex items-center gap-3 mb-4">
                {property.agent.avatar ? (
                  <img src={property.agent.avatar} className="w-12 h-12 rounded-full object-cover" alt="" />
                ) : (
                  <div className="w-12 h-12 rounded-full bg-primary flex items-center justify-center text-white font-bold text-lg">
                    {property.agent.name?.[0] ?? 'A'}
                  </div>
                )}
                <div>
                  <p className="text-body font-semibold">{property.agent.name}</p>
                  <p className="text-secondary text-xs">{property.agent.company}</p>
                </div>
              </div>
              <div className="flex flex-col gap-2">
                {property.agent.phone && (
                  <a href={`tel:${property.agent.phone}`}
                    className="flex items-center justify-center gap-2 bg-primary/10 hover:bg-primary/20 text-primaryDk border border-primary/20 rounded-xl py-2.5 text-sm font-semibold transition-colors">
                    <Phone size={15} /> {property.agent.phone}
                  </a>
                )}
                {property.agent.email && (
                  <a href={`mailto:${property.agent.email}`}
                    className="flex items-center justify-center gap-2 bg-surface2 hover:bg-border text-secondary border border-border rounded-xl py-2.5 text-sm font-semibold transition-colors">
                    <Mail size={15} /> Email Agent
                  </a>
                )}
              </div>
            </div>
          )}

          {/* Inquiry form */}
          <div className="bg-white border border-border rounded-2xl p-5 shadow-sm">
            <h3 className="text-body font-bold mb-4">Send an Inquiry</h3>
            {sent ? (
              <div className="text-center py-6">
                <p className="text-primary font-semibold mb-1">Message sent! ✓</p>
                <p className="text-secondary text-sm">The agent will get back to you soon.</p>
                <button onClick={() => setSent(false)} className="mt-3 text-primary text-sm font-medium">Send another</button>
              </div>
            ) : (
              <form onSubmit={sendInquiry} className="space-y-3">
                <input value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} placeholder="Your name" className="h-10 text-sm" />
                <input value={form.email} onChange={e => setForm(f => ({ ...f, email: e.target.value }))} placeholder="Email address" type="email" className="h-10 text-sm" />
                <input value={form.phone} onChange={e => setForm(f => ({ ...f, phone: e.target.value }))} placeholder="Phone (optional)" className="h-10 text-sm" />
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
    </div>
  )
}
