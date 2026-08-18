import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Plus, Building2, MapPin, Clock, CheckCircle, XCircle, Pencil, Trash2, X, Upload, Check, Loader2 } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { resizeImage } from '../lib/imageResize'
import { typeLabel } from '../lib/propertyTypes'
import { frameStyle } from '../lib/imagePosition'
import { useAuth } from '../context/AuthContext'

const STATUS_STYLE: Record<string, { label: string; color: string; icon: any }> = {
  active:   { label: 'Active',   color: 'bg-green-100 text-green-700',   icon: CheckCircle },
  pending:  { label: 'Pending',  color: 'bg-yellow-100 text-yellow-700', icon: Clock },
  rejected: { label: 'Rejected', color: 'bg-red-100 text-red-600',       icon: XCircle },
  sold:     { label: 'Sold',     color: 'bg-gray-100 text-gray-500',     icon: CheckCircle },
}

const TYPES = ['apartment', 'house', 'villa', 'land', 'orr_plot', 'commercial']
const LISTING_TYPES = [{ label: 'For Sale', value: 'sale' }, { label: 'For Lease', value: 'lease' }]

function fmt(price: number, unit?: string): string {
  const n = Number(price)
  const base = n >= 10000000 ? `₹${(n / 10000000).toFixed(2).replace(/\.?0+$/, '')}Cr`
             : n >= 100000   ? `₹${(n / 100000).toFixed(2).replace(/\.?0+$/, '')}L`
             : `₹${n.toLocaleString('en-IN')}`
  if (unit === 'sqft') return `${base}/sqft`
  if (unit === 'month') return `${base}/mo`
  return base
}

export default function MyListings() {
  const { user } = useAuth()
  const navigate = useNavigate()
  const [listings, setListings] = useState<any[]>([])
  const [loading, setLoading] = useState(true)

  // Edit panel
  const [editing, setEditing] = useState<any>(null)
  const [form, setForm] = useState<any>(null)
  const [saving, setSaving] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [editError, setEditError] = useState('')
  const fileRef = useRef<HTMLInputElement>(null)

  // Delete confirm
  const [deleting, setDeleting] = useState<any>(null)
  const [deleteLoading, setDeleteLoading] = useState(false)

  async function load() {
    if (!user) return
    const { data } = await supabase
      .from('properties').select('*').eq('user_id', user.id)
      .order('created_at', { ascending: false })
    setListings(data ?? [])
    setLoading(false)
  }

  useEffect(() => {
    if (!user) { navigate('/auth'); return }
    load()
  }, [user])

  if (!user) return null

  // Edit
  function openEdit(p: any, e: React.MouseEvent) {
    e.stopPropagation()
    setEditing(p)
    setForm({
      title: p.title ?? '',
      description: p.description ?? '',
      type: p.type ?? 'apartment',
      listing_type: p.listing_type ?? 'sale',
      price: p.price ?? '',
      price_unit: p.price_unit ?? 'total',
      size: p.size ?? '',
      address: p.address ?? '',
      city: p.city ?? '',
      state: p.state ?? '',
      zip: p.zip ?? '',
      contact_phone: p.contact_phone ?? '',
      images: p.images ?? [],
    })
    setEditError('')
  }

  const setF = (k: string, v: any) => setForm((f: any) => ({ ...f, [k]: v }))

  async function uploadImages(files: FileList) {
    setUploading(true)
    const urls: string[] = []
    for (const original of Array.from(files)) {
      // Downscale + re-encode before upload — see lib/imageResize.ts
      const file = (await resizeImage(original)).file
      const ext = file.name.split('.').pop() ?? 'jpg'
      const path = `properties/${Date.now()}-${Math.random().toString(36).slice(2)}.${ext}`
      const { error } = await supabase.storage.from('property-images').upload(path, file, { contentType: file.type })
      if (error) continue
      const { data } = supabase.storage.from('property-images').getPublicUrl(path)
      urls.push(data.publicUrl)
    }
    setF('images', [...(form.images ?? []), ...urls])
    setUploading(false)
  }

  async function saveEdit() {
    if (!user) { setEditError('You must be signed in'); return }
    if (!form.title.trim()) { setEditError('Title is required'); return }
    if (!form.price) { setEditError('Price is required'); return }
    setSaving(true)
    const { error } = await supabase.from('properties').update({
      title: form.title.trim(),
      description: form.description.trim(),
      type: form.type,
      listing_type: form.listing_type,
      price: Number(form.price),
      price_unit: form.price_unit,
      size: Number(form.size) || 0,
      address: form.address.trim(),
      city: form.city.trim(),
      state: form.state.trim(),
      zip: form.zip.trim(),
      contact_phone: form.contact_phone.trim() || null,
      images: form.images,
    }).eq('id', editing.id).eq('user_id', user.id)
    setSaving(false)
    if (error) { setEditError(error.message); return }
    setEditing(null)
    load()
  }

  // Delete
  async function confirmDelete() {
    if (!deleting || !user) return
    setDeleteLoading(true)
    await supabase.from('properties').delete().eq('id', deleting.id).eq('user_id', user.id)
    setDeleteLoading(false)
    setDeleting(null)
    load()
  }

  return (
    <div className="max-w-2xl mx-auto px-4 py-10">
      <div className="flex items-center justify-between mb-8">
        <div>
          <h1 className="text-2xl font-bold text-body">My Listings</h1>
          <p className="text-secondary text-sm mt-1">{listings.length} propert{listings.length !== 1 ? 'ies' : 'y'}</p>
        </div>
        {/* TODO: restore post listing — temporarily disabled
        <button
          onClick={() => navigate('/post-listing')}
          className="flex items-center gap-2 bg-primary hover:bg-primaryDk text-white px-4 py-2.5 rounded-xl font-semibold text-sm transition-colors"
        >
          <Plus size={16} /> Post New
        </button>
        */}
      </div>

      {loading ? (
        <div className="space-y-4">
          {[...Array(3)].map((_, i) => <div key={i} className="h-28 rounded-2xl bg-surface2 animate-pulse" />)}
        </div>
      ) : listings.length === 0 ? (
        <div className="text-center py-20">
          <div className="w-16 h-16 bg-primary/10 rounded-2xl flex items-center justify-center mx-auto mb-4">
            <Building2 size={28} className="text-primary" />
          </div>
          <h2 className="text-body font-bold mb-1">No listings yet</h2>
          <p className="text-secondary text-sm mb-6">Post your first property to get started</p>
          {/* TODO: restore post listing — temporarily disabled
          <button onClick={() => navigate('/post-listing')}
            className="bg-primary hover:bg-primaryDk text-white px-6 py-2.5 rounded-xl font-semibold text-sm transition-colors">
            Post a Listing
          </button>
          */}
        </div>
      ) : (
        <div className="space-y-4">
          {listings.map(p => {
            const status = STATUS_STYLE[p.status] ?? STATUS_STYLE.pending
            const StatusIcon = status.icon
            return (
              <div key={p.id}
                onClick={() => navigate(`/property/${p.id}`)}
                className="bg-white border border-border rounded-2xl p-4 flex gap-4 hover:shadow-md transition-all cursor-pointer group"
              >
                {(p.images ?? [])[0] ? (
                  <div className="w-24 h-24 rounded-xl overflow-hidden flex-shrink-0">
                    <img src={p.images[0]} alt={p.title} className="w-full h-full object-cover" style={frameStyle(p.image_positions, p.images[0])} />
                  </div>
                ) : (
                  <div className="w-24 h-24 rounded-xl bg-surface2 flex items-center justify-center flex-shrink-0">
                    <Building2 size={24} className="text-muted" />
                  </div>
                )}
                <div className="flex-1 min-w-0">
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="font-semibold text-body text-sm leading-snug truncate">{p.title}</h3>
                    <span className={`flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-full shrink-0 ${status.color}`}>
                      <StatusIcon size={11} />{status.label}
                    </span>
                  </div>
                  <div className="flex items-center gap-1 text-muted text-xs mt-1">
                    <MapPin size={11} />
                    <span className="truncate">{[p.address, p.city].filter(Boolean).join(', ')}</span>
                  </div>
                  <p className="text-primary font-bold text-sm mt-2">{fmt(p.price ?? 0, p.price_unit)}</p>
                  <div className="flex items-center gap-3 mt-2 text-xs text-muted">
                    <span>{typeLabel(p.type)}</span>
                    <span>·</span>
                    <span>{p.listing_type === 'sale' ? 'For Sale' : 'For Lease'}</span>
                    <span>·</span>
                    <span>{new Date(p.created_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}</span>
                  </div>
                </div>
                {/* Action buttons */}
                <div className="flex flex-col gap-2 justify-center opacity-0 group-hover:opacity-100 transition-opacity">
                  <button
                    onClick={e => openEdit(p, e)}
                    className="p-2 rounded-xl bg-primary/10 hover:bg-primary/20 text-primary transition-colors"
                    title="Edit"
                  >
                    <Pencil size={14} />
                  </button>
                  <button
                    onClick={e => { e.stopPropagation(); setDeleting(p) }}
                    className="p-2 rounded-xl bg-red-50 hover:bg-red-100 text-red-500 transition-colors"
                    title="Delete"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>
            )
          })}
        </div>
      )}

      {/* Edit slide-over */}
      {editing && form && (
        <div className="fixed inset-0 z-40 flex">
          <div className="flex-1 bg-black/40" onClick={() => setEditing(null)} />
          <div className="w-full max-w-lg bg-white h-full shadow-2xl flex flex-col overflow-hidden">
            <div className="flex items-center justify-between px-6 py-5 border-b border-border">
              <h2 className="text-lg font-bold text-body">Edit Listing</h2>
              <button onClick={() => setEditing(null)} className="p-2 hover:bg-surface2 rounded-xl transition-colors">
                <X size={18} className="text-secondary" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto px-6 py-6 space-y-5">
              {/* Images */}
              <div>
                <label className="text-xs font-semibold text-secondary uppercase tracking-wider block mb-2">Photos</label>
                <div className="flex flex-wrap gap-2">
                  {(form.images ?? []).map((url: string, i: number) => (
                    <div key={i} className="relative w-20 h-20 rounded-xl overflow-hidden group border border-border">
                      <img src={url} className="w-full h-full object-cover" alt="" />
                      {i === 0 && <span className="absolute bottom-0.5 left-0.5 bg-primary text-white text-[8px] font-bold px-1 py-0.5 rounded">Cover</span>}
                      <button type="button"
                        onClick={() => setF('images', form.images.filter((_: string, j: number) => j !== i))}
                        className="absolute top-0.5 right-0.5 bg-black/50 text-white rounded-full p-0.5 opacity-0 group-hover:opacity-100 transition-opacity">
                        <X size={10} />
                      </button>
                    </div>
                  ))}
                  <button type="button" onClick={() => fileRef.current?.click()} disabled={uploading}
                    className="w-20 h-20 rounded-xl border-2 border-dashed border-border hover:border-primary flex flex-col items-center justify-center gap-1 text-muted hover:text-primary transition-colors bg-surface2">
                    {uploading
                      ? <Loader2 size={16} className="animate-spin text-primary" />
                      : <><Upload size={16} /><span className="text-[10px] font-medium">Add</span></>}
                  </button>
                  <input ref={fileRef} type="file" accept="image/*" multiple className="hidden"
                    onChange={e => e.target.files && uploadImages(e.target.files)} />
                </div>
              </div>

              {/* Title */}
              <Field label="Title *" value={form.title} onChange={v => setF('title', v)} placeholder="e.g. 3BHK Apartment in Banjara Hills" />

              {/* Description */}
              <Field label="Description" value={form.description} onChange={v => setF('description', v)} placeholder="Describe the property..." multiline />

              {/* Type */}
              <div>
                <label className="text-xs font-semibold text-secondary uppercase tracking-wider block mb-2">Property Type</label>
                <div className="flex flex-wrap gap-2">
                  {TYPES.map(t => (
                    <button key={t} type="button" onClick={() => setF('type', t)}
                      className={`px-3 py-1.5 rounded-xl text-sm font-semibold border transition-colors ${form.type === t ? 'bg-primary border-primary text-white' : 'border-border text-secondary hover:text-body bg-white'}`}>
                      {typeLabel(t)}
                    </button>
                  ))}
                </div>
              </div>

              {/* Listing type */}
              <div>
                <label className="text-xs font-semibold text-secondary uppercase tracking-wider block mb-2">Listing Type</label>
                <div className="flex gap-2">
                  {LISTING_TYPES.map(lt => (
                    <button key={lt.value} type="button" onClick={() => setF('listing_type', lt.value)}
                      className={`px-3 py-1.5 rounded-xl text-sm font-semibold border transition-colors ${form.listing_type === lt.value ? 'bg-primary border-primary text-white' : 'border-border text-secondary hover:text-body bg-white'}`}>
                      {lt.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Price */}
              <div className="grid grid-cols-2 gap-3">
                <Field label="Price (₹) *" value={String(form.price)} onChange={v => setF('price', v)} placeholder="5000000" type="number" />
                <div>
                  <label className="text-xs font-semibold text-secondary uppercase tracking-wider block mb-2">Per</label>
                  <div className="flex gap-1">
                    {['total', 'sqft', 'month'].map(u => (
                      <button key={u} type="button" onClick={() => setF('price_unit', u)}
                        className={`flex-1 py-2 rounded-xl text-xs font-semibold border transition-colors ${form.price_unit === u ? 'bg-primary border-primary text-white' : 'border-border text-secondary bg-white'}`}>
                        {u}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <Field label="Size (sq ft)" value={String(form.size || '')} onChange={v => setF('size', v)} placeholder="1200" type="number" />

              {/* Location */}
              <Field label="Street Address" value={form.address} onChange={v => setF('address', v)} placeholder="Plot 10, MG Road" />
              <div className="grid grid-cols-2 gap-3">
                <Field label="City" value={form.city} onChange={v => setF('city', v)} placeholder="Hyderabad" />
                <Field label="State" value={form.state} onChange={v => setF('state', v)} placeholder="Telangana" />
              </div>
              <Field label="ZIP" value={form.zip} onChange={v => setF('zip', v)} placeholder="500001" />

              {/* Contact */}
              <Field label="Contact Number" value={form.contact_phone} onChange={v => setF('contact_phone', v)} placeholder="+91 98765 43210" type="tel" />

              {editError && (
                <div className="bg-red-50 border border-red-100 text-red-600 text-sm px-4 py-3 rounded-xl">{editError}</div>
              )}
            </div>

            <div className="px-6 py-4 border-t border-border flex gap-3">
              <button onClick={saveEdit} disabled={saving}
                className="flex-1 flex items-center justify-center gap-2 bg-primary hover:bg-primaryDk disabled:opacity-60 text-white py-2.5 rounded-xl font-semibold text-sm transition-colors">
                {saving ? <><Loader2 size={15} className="animate-spin" /> Saving…</> : <><Check size={15} /> Save Changes</>}
              </button>
              <button onClick={() => setEditing(null)}
                className="px-4 py-2.5 border border-border hover:bg-surface2 text-secondary rounded-xl font-semibold text-sm transition-colors">
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete confirm */}
      {deleting && (
        <div className="fixed inset-0 z-50 flex items-center justify-center px-4">
          <div className="absolute inset-0 bg-black/40" onClick={() => setDeleting(null)} />
          <div className="relative bg-white rounded-2xl shadow-2xl p-6 w-full max-w-sm">
            <div className="w-12 h-12 bg-red-100 rounded-2xl flex items-center justify-center mx-auto mb-4">
              <Trash2 size={22} className="text-red-500" />
            </div>
            <h3 className="text-body font-bold text-center mb-1">Delete Listing</h3>
            <p className="text-secondary text-sm text-center mb-6">
              Are you sure you want to delete <span className="font-semibold text-body">"{deleting.title}"</span>? This cannot be undone.
            </p>
            <div className="flex gap-3">
              <button onClick={() => setDeleting(null)}
                className="flex-1 py-2.5 border border-border rounded-xl text-sm font-semibold text-secondary hover:bg-surface2 transition-colors">
                Cancel
              </button>
              <button onClick={confirmDelete} disabled={deleteLoading}
                className="flex-1 py-2.5 bg-red-500 hover:bg-red-600 disabled:opacity-60 text-white rounded-xl text-sm font-semibold transition-colors flex items-center justify-center gap-2">
                {deleteLoading ? <Loader2 size={14} className="animate-spin" /> : null}
                Delete
              </button>
            </div>
          </div>
        </div>
      )}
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
        ? <textarea value={value} onChange={e => onChange(e.target.value)} placeholder={placeholder} rows={3}
            className="w-full px-3 py-2.5 border border-border rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-primary/30 resize-none" />
        : <input value={value} onChange={e => onChange(e.target.value)} placeholder={placeholder} type={type ?? 'text'}
            className="w-full px-3 py-2.5 border border-border rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-primary/30 h-10" />}
    </div>
  )
}
