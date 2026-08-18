import React, { useState, useRef, useEffect, useCallback } from 'react'
import { TILE_URL, TILE_OPTIONS } from '../lib/tiles'
import { useNavigate } from 'react-router-dom'
import { Upload, X, ArrowLeft, Check, Plus, MapPin, Navigation } from 'lucide-react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { supabase } from '../lib/supabase'
import { resizeImage } from '../lib/imageResize'
import { useAuth } from '../context/AuthContext'
import { typeLabel } from '../lib/propertyTypes'

// Fix Leaflet marker icons broken by Vite
delete (L.Icon.Default.prototype as any)._getIconUrl
L.Icon.Default.mergeOptions({
  iconRetinaUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/images/marker-icon-2x.png',
  iconUrl:       'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/images/marker-icon.png',
  shadowUrl:     'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/images/marker-shadow.png',
})

interface Plan { id: string; name: string; description: string; price_paise: number; listing_credits: number; badge: string | null }

const TYPES = ['apartment', 'house', 'villa', 'land', 'orr_plot', 'commercial']
const BHK_OPTIONS = ['Studio', '1 BHK', '2 BHK', '3 BHK', '4 BHK', '4+ BHK']
const CONDITION_OPTIONS = [{ label: 'New Property', value: 'new' }, { label: 'Resale', value: 'resale' }]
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
  contact_phone: '', bhk: '', property_condition: 'new',
}

export default function PostListing() {
  const { user } = useAuth()
  const navigate = useNavigate()
  const fileRef = useRef<HTMLInputElement>(null)
  const [form, setForm] = useState<any>(EMPTY)
  const [images, setImages] = useState<string[]>([])
  const [amenities, setAmenities] = useState<string[]>([])
  const [amenityInput, setAmenityInput] = useState('')
  const [lat, setLat] = useState(0)
  const [lng, setLng] = useState(0)
  const [uploading, setUploading] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [showPlanPicker, setShowPlanPicker] = useState(false)
  const [pendingToken, setPendingToken] = useState<string | undefined>()
  const [plans, setPlans] = useState<Plan[]>([])
  const [savedLocations, setSavedLocations] = useState<Array<{ label: string; lat: number; lng: number }>>([])

  useEffect(() => {
    supabase.from('plans').select('*').eq('active', true).order('sort_order').then(({ data }) => {
      if (data) setPlans(data as Plan[])
    })
  }, [])

  useEffect(() => {
    if (!user) return
    supabase.from('properties')
      .select('address, city, latitude, longitude')
      .eq('user_id', user.id)
      .not('latitude', 'is', null)
      .not('longitude', 'is', null)
      .order('created_at', { ascending: false })
      .limit(20)
      .then(({ data }) => {
        if (!data) return
        const seen = new Set<string>()
        const unique = data
          .filter((r: any) => r.latitude && r.longitude)
          .filter((r: any) => {
            const key = `${Number(r.latitude).toFixed(3)},${Number(r.longitude).toFixed(3)}`
            if (seen.has(key)) return false
            seen.add(key); return true
          })
          .slice(0, 5)
          .map((r: any) => ({ label: r.address || r.city || 'Saved location', lat: r.latitude, lng: r.longitude }))
        setSavedLocations(unique)
      })
  }, [user])
  const [phoneSuggestions, setPhoneSuggestions] = useState<string[]>([])
  const [showPhoneSuggestions, setShowPhoneSuggestions] = useState(false)

  // OTP verification
  const [otpSent, setOtpSent] = useState(false)
  const [otpValue, setOtpValue] = useState('')
  const [phoneVerified, setPhoneVerified] = useState(false)
  const [verifiedPhone, setVerifiedPhone] = useState('')
  const [otpSending, setOtpSending] = useState(false)
  const [otpVerifying, setOtpVerifying] = useState(false)
  const [otpError, setOtpError] = useState('')
  const [otpResendTimer, setOtpResendTimer] = useState(0)

  // Reset verified state when phone changes
  const handlePhoneChange = (value: string) => {
    set('contact_phone', value)
    if (phoneVerified && value !== verifiedPhone) {
      setPhoneVerified(false)
      setOtpSent(false)
      setOtpValue('')
      setOtpError('')
    }
  }

  const sendOtp = async () => {
    const phone = form.contact_phone.trim()
    if (!phone) { setOtpError('Enter a phone number first'); return }
    setOtpSending(true); setOtpError('')
    const { data: { session } } = await supabase.auth.getSession()
    const res = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/send-otp`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${session?.access_token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ phone }),
    })
    const data = await res.json()
    setOtpSending(false)
    if (data.error) { setOtpError(data.error); return }
    setOtpSent(true)
    setOtpResendTimer(30)
    const interval = setInterval(() => setOtpResendTimer(t => { if (t <= 1) { clearInterval(interval); return 0 } return t - 1 }), 1000)
  }

  const verifyOtp = async () => {
    if (otpValue.length !== 6) { setOtpError('Enter the 6-digit OTP'); return }
    setOtpVerifying(true); setOtpError('')
    const { data: { session } } = await supabase.auth.getSession()
    const res = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/verify-otp`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${session?.access_token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ phone: form.contact_phone.trim(), otp: otpValue }),
    })
    const data = await res.json()
    setOtpVerifying(false)
    if (data.verified) {
      setPhoneVerified(true)
      setVerifiedPhone(form.contact_phone.trim())
      setOtpSent(false)
      setOtpValue('')
    } else {
      setOtpError(data.error ?? 'Invalid OTP. Please try again.')
    }
  }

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
      <p className="text-secondary mb-6">Create an account to list your property on Sonthillu.</p>
      <button onClick={() => navigate('/auth')} className="bg-primary hover:bg-primaryDk text-white px-6 py-2.5 rounded-xl font-semibold transition-colors">Sign In</button>
    </div>
  )

  const set = (k: string, v: string) => setForm((f: any) => ({ ...f, [k]: v }))

  const uploadImages = async (files: FileList) => {
    setUploading(true)
    const urls: string[] = []
    for (const original of Array.from(files)) {
      // Downscale + re-encode before upload — see lib/imageResize.ts. Falls
      // back to the original file if the browser can't do it.
      const file = (await resizeImage(original)).file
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

  const doInsert = async () => {
    const phone = form.contact_phone.trim()
    const [{ error }] = await Promise.all([
      supabase.from('properties').insert({
        title: form.title.trim(), description: form.description.trim(),
        type: form.type, listing_type: form.listing_type,
        bhk: !['land', 'commercial', 'orr_plot'].includes(form.type) ? (form.bhk || null) : null,
        property_condition: form.property_condition || 'new',
        price: Number(form.price), price_unit: form.price_unit,
        size: Number(form.size) || 0,
        address: form.address.trim(), city: form.city.trim(),
        state: form.state.trim(), zip: form.zip.trim(),
        images, features: amenities,
        contact_phone: phone,
        status: 'pending', latitude: lat || null, longitude: lng || null,
        user_id: user.id,
      }),
      supabase.from('profiles').update({ phone }).eq('id', user.id),
    ])
    return error
  }

  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setError('')
    if (!form.title.trim()) { setError('Title is required'); return }
    if (!form.price)        { setError('Price is required'); return }
    if (!form.city.trim())    { setError('City is required'); return }
    if (!form.address.trim()) { setError('Street address is required'); return }
    if (!form.contact_phone.trim()) { setError('Contact number is required'); return }
    if (!form.property_condition) { setError('Please select New Property or Resale'); return }
    if (!['land', 'commercial', 'orr_plot'].includes(form.type) && !form.bhk) { setError('Please select BHK'); return }
    if (!lat || !lng) { setError('Please pin your property location on the map'); return }
    // OTP verification temporarily disabled
    // if (!phoneVerified) { setError('Please verify your contact number with OTP before submitting.'); return }

    setSaving(true)

    const { data: session } = await supabase.auth.getSession()
    const token = session?.session?.access_token

    // Call edge function without a plan first — checks free/credits
    // Use the existing deployed function just for the free/credits check (no Razorpay order is created)
    let orderData: any = {}
    try {
      const res = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/create-razorpay-order`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      })
      if (!res.ok) { const t = await res.text(); throw new Error(t || `Server error ${res.status}`) }
      orderData = await res.json()
    } catch (e: any) {
      setSaving(false)
      setError(e.message || 'Could not initiate payment. Please try again.')
      return
    }
    setSaving(false)

    if (orderData.error) { setError(orderData.error); return }

    if (orderData.free) {
      const err = await doInsert()
      if (err) { setError(err.message); return }
      navigate('/my-listings')
      alert('Listing submitted for review!')
      return
    }

    if (orderData.needs_payment) {
      // Show plan picker — store token for later use
      setPendingToken(token)
      setShowPlanPicker(true)
      return
    }
  }

  async function launchPayment(plan: string) {
    setShowPlanPicker(false)
    setSaving(true)

    const token = pendingToken

    let orderData: any = {}
    try {
      const res = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/create-phonepe-order`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ plan, redirectBase: import.meta.env.VITE_APP_URL || window.location.origin }),
      })
      if (!res.ok) { const t = await res.text(); throw new Error(t || `Server error ${res.status}`) }
      orderData = await res.json()
    } catch (e: any) {
      setSaving(false)
      setError(e.message || 'Could not initiate payment. Please try again.')
      return
    }
    setSaving(false)

    if (orderData.error) { setError(orderData.error); return }

    // Save form data so PaymentCallback can insert the listing after redirect
    const selectedPlan = plans.find(p => p.id === plan)
    sessionStorage.setItem('sonthillu_pending_payment', JSON.stringify({
      form,
      images,
      amenities,
      lat,
      lng,
      merchantOrderId: orderData.merchantOrderId,
      plan,
      planCredits: selectedPlan?.listing_credits ?? 1,
    }))

    // Redirect to PhonePe hosted checkout
    window.location.href = orderData.redirectUrl
  }


  return (
    <div className="max-w-2xl mx-auto px-4 py-10">

      {/* Plan Picker Modal */}
      {showPlanPicker && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm px-4">
          <div className="bg-surface rounded-2xl p-6 w-full max-w-sm shadow-2xl border border-border">
            <h2 className="text-lg font-bold text-body mb-1">Choose a plan</h2>
            <p className="text-secondary text-sm mb-5">Your first listing was free. Select a plan to continue.</p>

            {plans.map((p, i) => (
              <button key={p.id} onClick={() => launchPayment(p.id)}
                className={`w-full flex items-center justify-between p-4 rounded-xl transition-all text-left ${i < plans.length - 1 ? 'mb-3' : 'mb-4'} ${p.badge ? 'border-2 border-primary bg-primary/5 hover:bg-primary/10' : 'border border-border hover:border-primary bg-surface2 hover:bg-primary/5'}`}>
                <div>
                  <div className="font-semibold text-body">
                    {p.name}
                    {p.badge && <span className="ml-2 text-[10px] bg-primary text-white px-2 py-0.5 rounded-full font-bold">{p.badge}</span>}
                  </div>
                  <div className="text-secondary text-sm">{p.description}</div>
                </div>
                <div className="text-primary font-bold text-lg">₹{(p.price_paise / 100).toLocaleString('en-IN')}</div>
              </button>
            ))}

            <button onClick={() => setShowPlanPicker(false)}
              className="w-full text-center text-secondary text-sm hover:text-body transition-colors">
              Cancel
            </button>
          </div>
        </div>
      )}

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
                  className={`px-4 py-2 rounded-xl text-sm font-semibold border transition-colors ${form.type === t ? 'bg-primary border-primary text-white' : 'border-border text-secondary hover:text-body bg-white'}`}>
                  {typeLabel(t)}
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
          <div>
            <label className="text-xs font-semibold text-secondary uppercase tracking-wider block mb-2">New or Resale</label>
            <div className="flex gap-2">
              {CONDITION_OPTIONS.map(c => (
                <button key={c.value} type="button" onClick={() => set('property_condition', c.value)}
                  className={`px-4 py-2 rounded-xl text-sm font-semibold border transition-colors ${form.property_condition === c.value ? 'bg-primary border-primary text-white' : 'border-border text-secondary hover:text-body bg-white'}`}>
                  {c.label}
                </button>
              ))}
            </div>
          </div>
          {!['land', 'commercial', 'orr_plot'].includes(form.type) && (
            <div>
              <label className="text-xs font-semibold text-secondary uppercase tracking-wider block mb-2">BHK</label>
              <div className="flex flex-wrap gap-2">
                {BHK_OPTIONS.map(b => (
                  <button key={b} type="button" onClick={() => set('bhk', form.bhk === b ? '' : b)}
                    className={`px-4 py-2 rounded-xl text-sm font-semibold border transition-colors ${form.bhk === b ? 'bg-primary border-primary text-white' : 'border-border text-secondary hover:text-body bg-white'}`}>
                    {b}
                  </button>
                ))}
              </div>
            </div>
          )}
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
          <MapPicker
            lat={lat} lng={lng}
            onChange={(la, ln) => { setLat(la); setLng(ln) }}
            onReverseGeocode={(city, state) => {
              if (city && !form.city.trim()) set('city', city)
              if (state && !form.state.trim()) set('state', state)
            }}
            savedLocations={savedLocations}
          />
        </Section>

        {/* Contact */}
        <Section title="Contact">
          <div>
            <label className="text-xs font-semibold text-secondary uppercase tracking-wider block mb-2">Contact Number *</label>
            <div className="relative">
              <div className="flex gap-2">
                <div className="relative flex-1">
                  <input
                    value={form.contact_phone}
                    onChange={e => handlePhoneChange(e.target.value)}
                    onFocus={() => phoneSuggestions.length > 0 && setShowPhoneSuggestions(true)}
                    onBlur={() => setTimeout(() => setShowPhoneSuggestions(false), 150)}
                    placeholder="+91 98765 43210"
                    type="tel"
                    disabled={phoneVerified}
                    className={`h-10 text-sm w-full ${phoneVerified ? 'opacity-60 cursor-not-allowed' : ''}`}
                  />
                  {showPhoneSuggestions && phoneSuggestions.filter(p => !form.contact_phone || p.includes(form.contact_phone)).length > 0 && (
                    <div className="absolute top-full left-0 right-0 mt-1 bg-white border border-border rounded-xl shadow-lg z-20 overflow-hidden">
                      <p className="text-[10px] font-bold text-muted uppercase tracking-widest px-3 pt-2.5 pb-1">Your previous numbers</p>
                      {phoneSuggestions.filter(p => !form.contact_phone || p.includes(form.contact_phone)).map(p => (
                        <button key={p} type="button"
                          onMouseDown={() => { handlePhoneChange(p); setShowPhoneSuggestions(false) }}
                          className="w-full text-left px-3 py-2 text-sm text-body hover:bg-surface2 transition-colors">
                          {p}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
                {/* OTP verification temporarily disabled */}
                {false && phoneVerified ? (
                  <div className="flex items-center gap-1.5 px-3 h-10 rounded-xl bg-green-50 border border-green-200 text-green-700 text-xs font-semibold shrink-0">
                    <Check size={14} /> Verified
                  </div>
                ) : false && (
                  <button type="button" onClick={sendOtp} disabled={otpSending || !form.contact_phone.trim()}
                    className="h-10 px-4 rounded-xl bg-primary text-white text-xs font-semibold hover:bg-primaryDk disabled:opacity-50 transition-colors shrink-0">
                    {otpSending ? 'Sending…' : otpSent ? 'Resend' : 'Send OTP'}
                  </button>
                )}
              </div>

              {/* OTP input — temporarily disabled */}
              {false && otpSent && !phoneVerified && (
                <div className="mt-3 flex gap-2 items-center">
                  <input
                    value={otpValue}
                    onChange={e => setOtpValue(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    placeholder="Enter 6-digit OTP"
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    className="h-10 text-sm flex-1 tracking-widest font-mono"
                    autoFocus
                  />
                  <button type="button" onClick={verifyOtp} disabled={otpVerifying || otpValue.length !== 6}
                    className="h-10 px-4 rounded-xl bg-primary text-white text-xs font-semibold hover:bg-primaryDk disabled:opacity-50 transition-colors shrink-0">
                    {otpVerifying ? 'Verifying…' : 'Verify'}
                  </button>
                </div>
              )}

              {false && otpSent && !phoneVerified && (
                <p className="text-xs text-muted mt-1.5">
                  OTP sent to {form.contact_phone}.{' '}
                  {otpResendTimer > 0
                    ? <span>Resend in {otpResendTimer}s</span>
                    : <button type="button" onClick={sendOtp} className="text-primary font-semibold">Resend OTP</button>}
                </p>
              )}

              {otpError && <p className="text-xs text-red-500 mt-1.5">{otpError}</p>}
            </div>
            {/* OTP hint temporarily hidden */}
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

        {error && (
          <div className="flex items-start gap-3 bg-red-50 border-2 border-red-400 rounded-xl px-4 py-3.5">
            <span className="text-red-500 text-xl leading-none mt-0.5">⚠️</span>
            <p className="text-red-600 font-semibold text-base leading-snug">{error}</p>
          </div>
        )}

        <button type="submit" disabled={saving}
          className="w-full bg-primary hover:bg-primaryDk disabled:opacity-60 text-white py-3.5 rounded-xl font-bold text-base transition-colors shadow-sm">
          {saving ? 'Please wait…' : 'Submit Listing'}
        </button>
      </form>
    </div>
  )
}

function MapPicker({ lat, lng, onChange, onReverseGeocode, savedLocations }: {
  lat: number; lng: number
  onChange: (lat: number, lng: number) => void
  onReverseGeocode?: (city: string, state: string) => void
  savedLocations?: Array<{ label: string; lat: number; lng: number }>
}) {
  const containerRef = useRef<HTMLDivElement>(null)
  const mapRef      = useRef<L.Map | null>(null)
  const markerRef   = useRef<L.Marker | null>(null)
  const onChangeRef = useRef(onChange)
  const onRGRef     = useRef(onReverseGeocode)
  onChangeRef.current = onChange
  onRGRef.current     = onReverseGeocode
  const [detecting, setDetecting] = useState(false)
  const reverseGeocodeRef = useRef<(la: number, ln: number) => void>(() => {})

  const reverseGeocode = useCallback(async (la: number, ln: number) => {
    try {
      const res  = await fetch(`https://nominatim.openstreetmap.org/reverse?lat=${la}&lon=${ln}&format=json`)
      const data = await res.json()
      const city  = data.address?.city || data.address?.town || data.address?.village || ''
      const state = data.address?.state || ''
      onRGRef.current?.(city, state)
    } catch {}
  }, [])
  reverseGeocodeRef.current = reverseGeocode

  const jumpTo = useCallback((la: number, ln: number) => {
    if (!mapRef.current || !markerRef.current) return
    mapRef.current.setView([la, ln], 16)
    markerRef.current.setLatLng([la, ln])
    markerRef.current.setOpacity(1)
    onChangeRef.current(la, ln)
    reverseGeocodeRef.current(la, ln)
  }, [])

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return

    const defaultLat = 17.3850
    const defaultLng = 78.4867

    const map = L.map(containerRef.current, { scrollWheelZoom: true })
      .setView([defaultLat, defaultLng], 12)
    L.tileLayer(TILE_URL, TILE_OPTIONS).addTo(map)

    const marker = L.marker([defaultLat, defaultLng], { draggable: true, opacity: 0.4 }).addTo(map)

    marker.on('dragend', () => {
      const pos = marker.getLatLng()
      marker.setOpacity(1)
      onChangeRef.current(pos.lat, pos.lng)
      reverseGeocode(pos.lat, pos.lng)
    })

    map.on('click', (e: L.LeafletMouseEvent) => {
      marker.setLatLng(e.latlng)
      marker.setOpacity(1)
      onChangeRef.current(e.latlng.lat, e.latlng.lng)
      reverseGeocode(e.latlng.lat, e.latlng.lng)
    })

    mapRef.current    = map
    markerRef.current = marker

    // Auto-detect current location on init
    if (navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        pos => {
          const { latitude: la, longitude: ln } = pos.coords
          map.setView([la, ln], 15)
          marker.setLatLng([la, ln])
          marker.setOpacity(1)
          onChangeRef.current(la, ln)
          reverseGeocode(la, ln)
        },
        () => {}, // silently fall back to Hyderabad default
        { timeout: 6000 }
      )
    }

    return () => { map.remove(); mapRef.current = null }
  }, [reverseGeocode])

  // Sync external location changes (e.g. from detect button)
  useEffect(() => {
    if (!mapRef.current || !markerRef.current || !lat || !lng) return
    markerRef.current.setLatLng([lat, lng])
    markerRef.current.setOpacity(1)
    mapRef.current.setView([lat, lng], 15)
  }, [lat, lng])

  const detectLocation = () => {
    if (!navigator.geolocation) return
    setDetecting(true)
    navigator.geolocation.getCurrentPosition(
      pos => {
        setDetecting(false)
        onChangeRef.current(pos.coords.latitude, pos.coords.longitude)
        reverseGeocode(pos.coords.latitude, pos.coords.longitude)
      },
      () => setDetecting(false),
      { timeout: 8000 }
    )
  }

  return (
    <div>
      <div className="flex items-center justify-between mb-2">
        <label className="text-xs font-semibold text-secondary uppercase tracking-wider flex items-center gap-1.5">
          <MapPin size={12} /> Pin Location on Map
        </label>
        <button type="button" onClick={detectLocation} disabled={detecting}
          className="flex items-center gap-1 text-xs text-primary font-semibold hover:text-primaryDk disabled:opacity-50 transition-colors">
          <Navigation size={11} />
          {detecting ? 'Detecting…' : 'Use my location'}
        </button>
      </div>
      {savedLocations && savedLocations.length > 0 && (
        <div className="mb-2">
          <p className="text-sm font-bold text-body mb-2">Select a previously used location</p>
          <div className="flex flex-wrap gap-1.5">
            {savedLocations.map((loc, i) => (
              <button key={i} type="button" onClick={() => jumpTo(loc.lat, loc.lng)}
                className="flex items-center gap-1 px-2.5 py-1 rounded-full bg-surface2 border border-border text-xs text-secondary hover:border-primary hover:text-primary hover:bg-primary/5 transition-colors truncate max-w-[180px]">
                <MapPin size={9} className="shrink-0" />
                <span className="truncate">{loc.label}</span>
              </button>
            ))}
          </div>
        </div>
      )}
      <div ref={containerRef} style={{ height: 220, zIndex: 0 }}
        className="w-full rounded-xl overflow-hidden border border-border" />
      <p className="text-xs text-muted mt-1.5">
        {lat && lng
          ? `📍 ${lat.toFixed(5)}, ${lng.toFixed(5)}`
          : 'Tap the map or drag the pin to set your property location'}
      </p>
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
