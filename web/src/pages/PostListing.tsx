import React, { useState, useRef, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { Upload, X, ArrowLeft, Check, Plus } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../context/AuthContext'

const TYPES = ['apartment', 'house', 'villa', 'land']
const AMENITIES = [
  'Swimming Pool', 'Gym / Fitness Center', 'Parking', 'Security / CCTV',
  'Lift / Elevator', 'Power Backup', 'Water Supply 24/7', 'Garden / Park',
  "Children's Play Area", 'Club House', 'Wi-Fi', 'Air Conditioning',
  'Intercom', 'Maintenance Staff', 'Visitor Parking',
]
const LISTING_TYPES = [{ label: 'For Sale', value: 'sale' }, { label: 'For Lease', value: 'lease' }]
const EMPTY = {
  title: '', description: '', type: 'apartment', listing_type: 'sale',
  price: '', price_unit: 'total', size: '', address: '', city: '', state: '', zip: '',
  contact_phone: '',
}

export default function PostListing() {
  const { user } = useAuth()
  const navigate = useNavigate()
  const fileRef = useRef<HTMLInputElement>(null)
  const [form, setForm] = useState<any>(EMPTY)
  const [images, setImages] = useState<string[]>([])
  const [amenities, setAmenities] = useState<string[]>([])
  const [amenityInput, setAmenityInput] = useState('')
  const [uploading, setUploading] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [phoneSuggestions, setPhoneSuggestions] = useState<string[]>([])
  const [showPhoneSuggestions, setShowPhoneSuggestions] = useState(false)

  // Load phone numbers from user's existing listings once
  useEffect(() => {
    if (!user) return
    supabase.from('properties').select('contact_phone').eq('user_id', user.id).not('contact_phone', 'is', null)
      .then(({ data }) => {
        const unique = [...new Set((data ?? []).map((r: any) => r.contact_phone).filter(Boolean))]
        setPhoneSuggestions(unique)
      })
  }, [user])

  if (!user) return (
    <div className="max-w-lg mx-auto px-4 py-24 text-center">
      <h2 className="text-xl font-bold text-body mb-2">Sign in to post a listing</h2>
      <p className="text-secondary mb-6">Create an account to list your property on XReal.</p>
      <button onClick={() => navigate('/auth')} className="bg-primary hover:bg-primaryDk text-white px-6 py-2.5 rounded-xl font-semibold transition-colors">Sign In</button>
    </div>
  )

  const set = (k: string, v: string) => setForm((f: any) => ({ ...f, [k]: v }))

  const uploadImages = async (files: FileList) => {
    setUploading(true)
    const urls: string[] = []
    for (const file of Array.from(files)) {
      const ext = file.name.split('.').pop() ?? 'jpg'
      const path = `properties/${Date.now()}-${Math.random().toString(36).slice(2)}.${ext}`
      const { error } = await supabase.storage.from('property-images').upload(path, file, { contentType: file.type })
      if (error) continue
      const { data } = supabase.storage.from('property-images').getPublicUrl(path)
      urls.push(data.publicUrl)
    }
    setImages(prev => [...prev, ...urls])
    setUploading(false)
  }

  const toggleAmenity = (a: string) =>
    setAmenities(prev => prev.includes(a) ? prev.filter(x => x !== a) : [...prev, a])

  const addCustomAmenity = () => {
    const v = amenityInput.trim()
    if (v && !amenities.includes(v)) { setAmenities(a => [...a, v]); setAmenityInput('') }
  }

  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setError('')
    if (!form.title.trim()) { setError('Title is required'); return }
    if (!form.price)        { setError('Price is required'); return }
    if (!form.city.trim())    { setError('City is required'); return }
    if (!form.address.trim()) { setError('Street address is required'); return }
    if (!form.contact_phone.trim()) { setError('Contact number is required'); return }
    setSaving(true)
    const phone = form.contact_phone.trim()
    const [{ error }] = await Promise.all([
      supabase.from('properties').insert({
        title: form.title.trim(), description: form.description.trim(),
        type: form.type, listing_type: form.listing_type,
        price: Number(form.price), price_unit: form.price_unit,
        size: Number(form.size) || 0,
        address: form.address.trim(), city: form.city.trim(),
        state: form.state.trim(), zip: form.zip.trim(),
        images, features: amenities,
        contact_phone: phone,
        status: 'pending', latitude: 0, longitude: 0,
        user_id: user.id,
      }),
      supabase.from('profiles').update({ phone }).eq('id', user.id),
    ])
    setSaving(false)
    if (error) { setError(error.message); return }
    navigate('/profile')
    alert('Listing submitted for review!')
  }


  return (
    <div className="max-w-2xl mx-auto px-4 py-10">
      <button onClick={() => navigate(-1)} className="flex items-center gap-2 text-secondary hover:text-body text-sm mb-8 transition-colors">
        <ArrowLeft size={16} /> Back
      </button>
      <h1 className="text-3xl font-bold text-body mb-2">Post a Listing</h1>
      <p className="text-secondary text-sm mb-8">Your listing will be reviewed before going live.</p>

      <form onSubmit={submit} className="space-y-5">
        {/* Photos */}
        <Section title="Photos">
          <div className="flex flex-wrap gap-3">
            {images.map((url, i) => (
              <div key={i} className="relative w-24 h-24 rounded-xl overflow-hidden group border border-border">
                <img src={url} className="w-full h-full object-cover" alt="" />
                {i === 0 && <span className="absolute bottom-1 left-1 bg-primary text-white text-[9px] font-bold px-1.5 py-0.5 rounded">Cover</span>}
                <button type="button" onClick={() => setImages(imgs => imgs.filter((_, j) => j !== i))}
                  className="absolute top-1 right-1 bg-black/40 hover:bg-black/60 text-white rounded-full p-0.5 opacity-0 group-hover:opacity-100 transition-opacity">
                  <X size={12} />
                </button>
              </div>
            ))}
            <button type="button" onClick={() => fileRef.current?.click()} disabled={uploading}
              className="w-24 h-24 rounded-xl border-2 border-dashed border-border hover:border-primary flex flex-col items-center justify-center gap-1 text-muted hover:text-primary transition-colors bg-surface2">
              {uploading
                ? <div className="w-5 h-5 border-2 border-primary border-t-transparent rounded-full animate-spin" />
                : <><Upload size={20} /><span className="text-xs font-medium">Add</span></>}
            </button>
            <input ref={fileRef} type="file" accept="image/*" multiple className="hidden"
              onChange={e => e.target.files && uploadImages(e.target.files)} />
          </div>
        </Section>

        {/* Basic info */}
        <Section title="Basic Details">
          <Field label="Title *" value={form.title} onChange={v => set('title', v)} placeholder="e.g. 3BHK Apartment in Banjara Hills" />
          <Field label="Description" value={form.description} onChange={v => set('description', v)} placeholder="Describe the property..." multiline />
          <div>
            <label className="text-xs font-semibold text-secondary uppercase tracking-wider block mb-2">Property Type</label>
            <div className="flex flex-wrap gap-2">
              {TYPES.map(t => (
                <button key={t} type="button" onClick={() => set('type', t)}
                  className={`px-4 py-2 rounded-xl text-sm font-semibold capitalize border transition-colors ${form.type === t ? 'bg-primary border-primary text-white' : 'border-border text-secondary hover:text-body bg-white'}`}>
                  {t}
                </button>
              ))}
            </div>
          </div>
          <div>
            <label className="text-xs font-semibold text-secondary uppercase tracking-wider block mb-2">Listing Type</label>
            <div className="flex gap-2">
              {LISTING_TYPES.map(lt => (
                <button key={lt.value} type="button" onClick={() => set('listing_type', lt.value)}
                  className={`px-4 py-2 rounded-xl text-sm font-semibold border transition-colors ${form.listing_type === lt.value ? 'bg-primary border-primary text-white' : 'border-border text-secondary hover:text-body bg-white'}`}>
                  {lt.label}
                </button>
              ))}
            </div>
          </div>
        </Section>

        {/* Pricing */}
        <Section title="Pricing & Size">
          <div className="grid grid-cols-2 gap-4">
            <Field label="Price (₹) *" value={form.price} onChange={v => set('price', v)} placeholder="e.g. 5000000" type="number" />
            <div>
              <label className="text-xs font-semibold text-secondary uppercase tracking-wider block mb-2">Per</label>
              <div className="flex gap-2">
                {['total', 'sqft', 'month'].map(u => (
                  <button key={u} type="button" onClick={() => set('price_unit', u)}
                    className={`flex-1 py-2 rounded-xl text-xs font-semibold border transition-colors ${form.price_unit === u ? 'bg-primary border-primary text-white' : 'border-border text-secondary bg-white'}`}>
                    {u}
                  </button>
                ))}
              </div>
            </div>
          </div>
          <Field label="Size (sq ft)" value={form.size} onChange={v => set('size', v)} placeholder="e.g. 1200" type="number" />
        </Section>

        {/* Location */}
        <Section title="Location">
          <Field label="Street Address *" value={form.address} onChange={v => set('address', v)} placeholder="Plot 10, MG Road" />
          <div className="grid grid-cols-2 gap-4">
            <Field label="City *" value={form.city} onChange={v => set('city', v)} placeholder="Hyderabad" />
            <Field label="State" value={form.state} onChange={v => set('state', v)} placeholder="Telangana" />
          </div>
          <Field label="ZIP" value={form.zip} onChange={v => set('zip', v)} placeholder="500001" />
        </Section>

        {/* Contact */}
        <Section title="Contact">
          <div>
            <label className="text-xs font-semibold text-secondary uppercase tracking-wider block mb-2">Contact Number *</label>
            <div className="relative">
              <input
                value={form.contact_phone}
                onChange={e => set('contact_phone', e.target.value)}
                onFocus={() => phoneSuggestions.length > 0 && setShowPhoneSuggestions(true)}
                onBlur={() => setTimeout(() => setShowPhoneSuggestions(false), 150)}
                placeholder="+91 98765 43210"
                type="tel"
                className="h-10 text-sm w-full"
              />
              {showPhoneSuggestions && phoneSuggestions.filter(p => !form.contact_phone || p.includes(form.contact_phone)).length > 0 && (
                <div className="absolute top-full left-0 right-0 mt-1 bg-white border border-border rounded-xl shadow-lg z-20 overflow-hidden">
                  <p className="text-[10px] font-bold text-muted uppercase tracking-widest px-3 pt-2.5 pb-1">Your previous numbers</p>
                  {phoneSuggestions.filter(p => !form.contact_phone || p.includes(form.contact_phone)).map(p => (
                    <button
                      key={p}
                      type="button"
                      onMouseDown={() => { set('contact_phone', p); setShowPhoneSuggestions(false) }}
                      className="w-full text-left px-3 py-2 text-sm text-body hover:bg-surface2 transition-colors"
                    >
                      {p}
                    </button>
                  ))}
                </div>
              )}
            </div>
            <p className="text-xs text-muted mt-1.5">This number will be shown to interested buyers/tenants.</p>
          </div>
        </Section>

        {/* Amenities */}
        <Section title="Amenities">
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            {AMENITIES.map(a => {
              const selected = amenities.includes(a)
              return (
                <button
                  key={a}
                  type="button"
                  onClick={() => toggleAmenity(a)}
                  className={`flex items-center gap-2 px-3 py-2.5 rounded-xl border text-sm font-medium transition-colors text-left ${
                    selected
                      ? 'bg-primary/10 border-primary text-primaryDk'
                      : 'bg-white border-border text-secondary hover:border-primary/40 hover:text-body'
                  }`}
                >
                  <span className={`w-4 h-4 rounded flex items-center justify-center shrink-0 ${selected ? 'bg-primary' : 'border border-border bg-white'}`}>
                    {selected && <Check size={11} color="white" strokeWidth={3} />}
                  </span>
                  {a}
                </button>
              )
            })}
          </div>

          {/* Custom amenity input */}
          <div className="pt-2 border-t border-border mt-2">
            <p className="text-xs text-muted mb-2">Add a custom amenity</p>
            <div className="flex gap-2">
              <input
                value={amenityInput}
                onChange={e => setAmenityInput(e.target.value)}
                onKeyDown={e => e.key === 'Enter' && (e.preventDefault(), addCustomAmenity())}
                placeholder="e.g. Rooftop Terrace"
                className="flex-1 h-10 text-sm"
              />
              <button type="button" onClick={addCustomAmenity}
                className="bg-primary hover:bg-primaryDk text-white px-4 rounded-xl font-semibold text-sm flex items-center gap-1 transition-colors">
                <Plus size={15} /> Add
              </button>
            </div>
            {/* Custom chips (not in predefined list) */}
            {amenities.filter(a => !AMENITIES.includes(a)).length > 0 && (
              <div className="flex flex-wrap gap-2 mt-2">
                {amenities.filter(a => !AMENITIES.includes(a)).map((a, i) => (
                  <span key={i} className="flex items-center gap-1.5 bg-surface2 border border-border rounded-full px-3 py-1 text-sm text-secondary">
                    {a}
                    <button type="button" onClick={() => setAmenities(as => as.filter(x => x !== a))}>
                      <X size={12} className="hover:text-body" />
                    </button>
                  </span>
                ))}
              </div>
            )}
          </div>
        </Section>

        {error && <p className="text-red-500 text-sm">{error}</p>}

        <button type="submit" disabled={saving}
          className="w-full bg-primary hover:bg-primaryDk disabled:opacity-60 text-white py-3.5 rounded-xl font-bold text-base transition-colors shadow-sm">
          {saving ? 'Submitting…' : 'Submit Listing'}
        </button>
      </form>
    </div>
  )
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="bg-white border border-border rounded-2xl p-6 space-y-4 shadow-sm">
      <h2 className="text-body font-bold">{title}</h2>
      {children}
    </div>
  )
}

function Field({ label, value, onChange, placeholder, multiline, type }: {
  label: string; value: string; onChange: (v: string) => void
  placeholder?: string; multiline?: boolean; type?: string
}) {
  return (
    <div>
      <label className="text-xs font-semibold text-secondary uppercase tracking-wider block mb-2">{label}</label>
      {multiline
        ? <textarea value={value} onChange={e => onChange(e.target.value)} placeholder={placeholder} rows={4} className="resize-none text-sm" />
        : <input value={value} onChange={e => onChange(e.target.value)} placeholder={placeholder} type={type ?? 'text'} className="h-10 text-sm" />}
    </div>
  )
}
