import React, { useEffect, useRef, useState, KeyboardEvent, useCallback } from 'react'
import { supabase } from '../lib/supabase'
import { Plus, Pencil, Trash2, Search, X, Upload, ImagePlus, ChevronDown, Check, MapPin, Building2, DollarSign, Calendar, Car, Tag, Star, ZoomIn, ChevronLeft, ChevronRight } from 'lucide-react'

const EMPTY = {
  title: '', description: '', type: 'apartment', listing_type: 'lease',
  status: 'active', featured: false, price: '', price_unit: 'month',
  size: '', address: '', city: '', state: '', zip: '',
  latitude: '', longitude: '', parking_spaces: '', year_built: '',
  zoning: '', contact_phone: '',
}

export default function Properties() {
  const [rows, setRows] = useState<any[]>([])
  const [search, setSearch] = useState('')
  const [suggestions, setSuggestions] = useState<any[]>([])
  const [showSuggestions, setShowSuggestions] = useState(false)
  const [loading, setLoading] = useState(true)
  const [modal, setModal] = useState<'add' | 'edit' | null>(null)
  const [form, setForm] = useState<any>(EMPTY)
  const [saving, setSaving] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [detail, setDetail] = useState<any>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const [amenityInput, setAmenityInput] = useState('')
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const [lightbox, setLightbox] = useState<{ images: string[]; index: number } | null>(null)

  async function load(q = '') {
    setLoading(true)
    let query = supabase.from('properties').select('*').order('created_at', { ascending: false })
    if (q) {
      query = query.or(
        `title.ilike.%${q}%,city.ilike.%${q}%,contact_phone.ilike.%${q}%,address.ilike.%${q}%`
      )
    }
    const { data } = await query
    setRows(data ?? [])
    setLoading(false)
  }

  const fetchSuggestions = useCallback(async (q: string) => {
    if (!q.trim()) { setSuggestions([]); return }
    const { data } = await supabase
      .from('properties')
      .select('id, title, city, contact_phone, images, type')
      .or(`title.ilike.%${q}%,city.ilike.%${q}%,contact_phone.ilike.%${q}%`)
      .limit(6)
    setSuggestions(data ?? [])
  }, [])

  useEffect(() => { load() }, [])

  function handleSearchChange(value: string) {
    setSearch(value)
    setShowSuggestions(true)
    if (debounceRef.current) clearTimeout(debounceRef.current)
    debounceRef.current = setTimeout(() => fetchSuggestions(value), 250)
  }

  function applySearch(q: string) {
    setSearch(q)
    setShowSuggestions(false)
    setSuggestions([])
    load(q)
  }

  function clearSearch() {
    setSearch('')
    setSuggestions([])
    setShowSuggestions(false)
    load('')
  }

  function openAdd() { setForm({ ...EMPTY }); setModal('add') }
  function openEdit(row: any) {
    setForm({ ...row })
    setModal('edit')
  }

  async function handleImageUpload(files: FileList | null) {
    if (!files || files.length === 0) return
    setUploading(true)
    const uploaded: string[] = []
    for (const file of Array.from(files)) {
      const ext = file.name.split('.').pop()
      const path = `properties/${Date.now()}-${Math.random().toString(36).slice(2)}.${ext}`
      const { error } = await supabase.storage.from('property-images').upload(path, file, { upsert: false })
      if (!error) {
        const { data } = supabase.storage.from('property-images').getPublicUrl(path)
        uploaded.push(data.publicUrl)
      }
    }
    setForm((f: any) => ({ ...f, images: [...(f.images ?? []), ...uploaded] }))
    setUploading(false)
  }

  function removeImage(url: string) {
    setForm((f: any) => ({ ...f, images: (f.images ?? []).filter((u: string) => u !== url) }))
  }

  async function save() {
    setSaving(true)
    const payload = {
      ...form,
      price: Number(form.price),
      size: Number(form.size),
      latitude: Number(form.latitude) || 0,
      longitude: Number(form.longitude) || 0,
      parking_spaces: form.parking_spaces ? Number(form.parking_spaces) : null,
      year_built: form.year_built ? Number(form.year_built) : null,
      images: form.images ?? [],
      features: form.features ?? [],
      contact_phone: form.contact_phone || null,
    }

    const { error } = modal === 'add'
      ? await supabase.from('properties').insert(payload)
      : await supabase.from('properties').update(payload).eq('id', form.id)

    setSaving(false)

    if (error) {
      console.error('Save error:', error)
      alert(`Failed to save: ${error.message}`)
      return
    }

    setModal(null)
    load()
  }

  async function del(id: string) {
    if (!confirm('Delete this property?')) return
    await supabase.from('properties').delete().eq('id', id)
    load()
  }

  return (
    <div className="p-6 max-w-6xl">
      <div className="flex items-center justify-between mb-6">
        <div>
          <h2 className="text-base font-semibold text-gray-900">Properties</h2>
          <p className="text-sm text-gray-500 mt-0.5">{rows.length} total listings</p>
        </div>
        <button onClick={openAdd} className="flex items-center gap-2 bg-[#3ECF8E] text-white px-3 py-1.5 rounded-md text-xs font-medium hover:bg-[#2db97d] transition-colors">
          <Plus size={14} /> Add Property
        </button>
      </div>

      {/* Search */}
      <div className="relative mb-5">
        <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 z-10" />
        <input
          className="w-full pl-9 pr-8 py-2.5 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-primary/30"
          placeholder="Search by title, city or phone…"
          value={search}
          onChange={e => handleSearchChange(e.target.value)}
          onFocus={() => search && setShowSuggestions(true)}
          onBlur={() => setTimeout(() => setShowSuggestions(false), 150)}
          onKeyDown={e => e.key === 'Enter' && applySearch(search)}
        />
        {search && (
          <button onClick={clearSearch} className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600">
            <X size={14} />
          </button>
        )}
        {showSuggestions && suggestions.length > 0 && (
          <div className="absolute top-full left-0 right-0 mt-1 bg-white border border-gray-200 rounded-xl shadow-lg z-20 overflow-hidden">
            {suggestions.map(p => (
              <button
                key={p.id}
                onMouseDown={() => applySearch(p.title)}
                className="w-full flex items-center gap-3 px-4 py-2.5 hover:bg-gray-50 transition-colors text-left"
              >
                {(p.images ?? [])[0] ? (
                  <img src={p.images[0]} alt="" className="w-8 h-8 rounded-lg object-cover flex-shrink-0" />
                ) : (
                  <div className="w-8 h-8 rounded-lg bg-gray-100 flex items-center justify-center flex-shrink-0">
                    <Building2 size={14} className="text-gray-400" />
                  </div>
                )}
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium text-gray-900 truncate">{p.title}</p>
                  <div className="flex items-center gap-2 text-xs text-gray-400">
                    {p.city && <span className="flex items-center gap-1"><MapPin size={10} />{p.city}</span>}
                    {p.contact_phone && <span>· {p.contact_phone}</span>}
                  </div>
                </div>
                <TypeBadge type={p.type} />
              </button>
            ))}
            <button
              onMouseDown={() => applySearch(search)}
              className="w-full px-4 py-2.5 text-xs font-medium text-[#3ECF8E] hover:bg-gray-50 transition-colors text-left border-t border-gray-100"
            >
              Search all results for "{search}" →
            </button>
          </div>
        )}
      </div>

      {/* Table */}
      <div className="border border-gray-200 rounded-lg overflow-hidden bg-white">
        <table className="w-full">
          <thead>
            <tr className="border-b border-gray-100 bg-gray-50">
              <th className="text-left px-4 py-2.5 text-xs font-medium text-gray-500">Property</th>
              <th className="text-left px-4 py-2.5 text-xs font-medium text-gray-500">Type</th>
              <th className="text-left px-4 py-2.5 text-xs font-medium text-gray-500">City</th>
              <th className="text-left px-4 py-2.5 text-xs font-medium text-gray-500">Price</th>
              <th className="text-left px-4 py-2.5 text-xs font-medium text-gray-500">Status</th>
              <th className="text-left px-4 py-2.5 text-xs font-medium text-gray-500">Contact</th>
              <th className="text-left px-4 py-2.5 text-xs font-medium text-gray-500"></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-50">
            {loading ? (
              <tr><td colSpan={7} className="px-4 py-8 text-center text-xs text-gray-400">Loading…</td></tr>
            ) : rows.length === 0 ? (
              <tr><td colSpan={7} className="px-4 py-8 text-center text-xs text-gray-400">No properties found</td></tr>
            ) : rows.map(p => (
              <tr key={p.id} onClick={() => setDetail(p)} className="hover:bg-gray-50/50 transition-colors cursor-pointer">
                <td className="px-4 py-3">
                  <div className="flex items-center gap-2.5">
                    <div className="w-8 h-8 rounded-md overflow-hidden bg-gray-100 flex-shrink-0">
                      {(p.images ?? [])[0]
                        ? <img src={p.images[0]} alt="" className="w-full h-full object-cover" />
                        : <div className="w-full h-full flex items-center justify-center"><Building2 size={12} className="text-gray-300" /></div>}
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm text-gray-800 font-medium truncate max-w-[160px]">{p.title}</p>
                      {p.featured && <span className="text-[10px] text-amber-500 font-semibold">★ Featured</span>}
                    </div>
                  </div>
                </td>
                <td className="px-4 py-3"><TypeBadge type={p.type} /></td>
                <td className="px-4 py-3">
                  <div className="flex items-center gap-1 text-xs text-gray-500">
                    <MapPin size={10} className="text-gray-300" />{p.city}
                  </div>
                </td>
                <td className="px-4 py-3 text-xs text-gray-700 font-medium whitespace-nowrap">
                  ₹{Number(p.price).toLocaleString('en-IN')}
                  <span className="text-gray-400 font-normal">/{p.price_unit}</span>
                </td>
                <td className="px-4 py-3"><StatusBadge status={p.status} /></td>
                <td className="px-4 py-3 text-xs text-gray-500">{p.contact_phone ?? '—'}</td>
                <td className="px-4 py-3" onClick={e => e.stopPropagation()}>
                  <div className="flex items-center gap-1">
                    <button onClick={() => openEdit(p)} className="p-1 rounded hover:bg-gray-100 text-gray-400 hover:text-gray-700 transition-colors"><Pencil size={13} /></button>
                    <button onClick={() => del(p.id)} className="p-1 rounded hover:bg-red-50 text-gray-400 hover:text-red-500 transition-colors"><Trash2 size={13} /></button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Detail slide-over */}
      {detail && !modal && (
        <div className="fixed inset-0 z-50 flex">
          <div className="flex-1 bg-black/30" onClick={() => setDetail(null)} />
          <div className="w-[480px] bg-white flex flex-col shadow-2xl border-l border-gray-200 h-full">

            {/* Header */}
            <div className="flex items-center justify-between px-6 py-4 border-b border-gray-200 flex-shrink-0">
              <div className="flex items-center gap-2">
                <TypeBadge type={detail.type} />
                <StatusBadge status={detail.status} />
                {detail.featured && <span className="flex items-center gap-1 text-xs text-amber-500 font-semibold"><Star size={11} className="fill-amber-400" />Featured</span>}
              </div>
              <div className="flex items-center gap-1">
                <button onClick={() => { setDetail(null); openEdit(detail) }} className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-gray-600 hover:bg-gray-100 rounded-md transition-colors">
                  <Pencil size={12} /> Edit
                </button>
                <button onClick={() => setDetail(null)} className="w-7 h-7 flex items-center justify-center rounded-md hover:bg-gray-100 text-gray-400 hover:text-gray-700 transition-colors">
                  <X size={16} />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto">
              {/* Image gallery */}
              {(detail.images ?? []).length > 0 && (
                <div className="bg-gray-100">
                  {/* Main image — click to open lightbox */}
                  <div
                    className="relative h-72 w-full overflow-hidden cursor-zoom-in group"
                    onClick={() => setLightbox({ images: detail.images, index: 0 })}
                  >
                    <img src={detail.images[0]} alt={detail.title} className="w-full h-full object-cover" />
                    <div className="absolute inset-0 bg-black/0 group-hover:bg-black/20 transition-colors flex items-center justify-center">
                      <ZoomIn size={28} className="text-white opacity-0 group-hover:opacity-100 transition-opacity drop-shadow-lg" />
                    </div>
                    {detail.images.length > 1 && (
                      <span className="absolute bottom-2 right-2 bg-black/50 text-white text-xs px-2 py-0.5 rounded-full">
                        1 / {detail.images.length}
                      </span>
                    )}
                  </div>
                  {/* Thumbnail strip */}
                  {detail.images.length > 1 && (
                    <div className="flex gap-2 p-2.5 overflow-x-auto bg-gray-50 border-b border-gray-100">
                      {detail.images.map((url: string, i: number) => (
                        <img
                          key={i}
                          src={url}
                          alt=""
                          className={`w-20 h-20 flex-shrink-0 rounded-lg object-cover cursor-pointer transition-all hover:opacity-100 ${i === 0 ? 'ring-2 ring-[#3ECF8E] opacity-100' : 'opacity-60'}`}
                          onClick={() => {
                            const imgs = [...detail.images]
                            imgs.splice(i, 1)
                            imgs.unshift(url)
                            setDetail({ ...detail, images: imgs })
                          }}
                        />
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* Title & address */}
              <div className="px-6 py-5 border-b border-gray-100">
                <h2 className="text-base font-semibold text-gray-900 mb-1">{detail.title}</h2>
                {detail.address && (
                  <div className="flex items-start gap-1.5 text-sm text-gray-500">
                    <MapPin size={13} className="mt-0.5 flex-shrink-0 text-gray-400" />
                    <span>{detail.address}, {detail.city}{detail.state ? `, ${detail.state}` : ''} {detail.zip ?? ''}</span>
                  </div>
                )}
              </div>

              {/* Key stats */}
              <div className="grid grid-cols-3 divide-x divide-gray-100 border-b border-gray-100">
                <div className="px-5 py-4">
                  <p className="text-[10px] font-semibold text-gray-400 uppercase tracking-wider mb-1">Price</p>
                  <p className="text-sm font-bold text-gray-900">₹{Number(detail.price).toLocaleString('en-IN')}</p>
                  <p className="text-xs text-gray-400">per {detail.price_unit}</p>
                </div>
                <div className="px-5 py-4">
                  <p className="text-[10px] font-semibold text-gray-400 uppercase tracking-wider mb-1">Size</p>
                  <p className="text-sm font-bold text-gray-900">{detail.size ? `${Number(detail.size).toLocaleString('en-IN')}` : '—'}</p>
                  <p className="text-xs text-gray-400">sq ft</p>
                </div>
                <div className="px-5 py-4">
                  <p className="text-[10px] font-semibold text-gray-400 uppercase tracking-wider mb-1">Listing</p>
                  <p className="text-sm font-bold text-gray-900 capitalize">{detail.listing_type === 'lease' ? 'For Lease' : 'For Sale'}</p>
                </div>
              </div>

              {/* Description */}
              {detail.description && (
                <div className="px-6 py-5 border-b border-gray-100">
                  <p className="text-[10px] font-semibold text-gray-400 uppercase tracking-wider mb-2">Description</p>
                  <p className="text-sm text-gray-600 leading-relaxed whitespace-pre-line">{detail.description}</p>
                </div>
              )}

              {/* Details grid */}
              <div className="px-6 py-5 border-b border-gray-100">
                <p className="text-[10px] font-semibold text-gray-400 uppercase tracking-wider mb-3">Details</p>
                <div className="space-y-2.5">
                  {detail.contact_phone && <DetailRow icon={<Tag size={13} />} label="Contact" value={detail.contact_phone} />}
                  {detail.parking_spaces && <DetailRow icon={<Car size={13} />} label="Parking" value={`${detail.parking_spaces} spaces`} />}
                  {detail.year_built && <DetailRow icon={<Calendar size={13} />} label="Year built" value={detail.year_built} />}
                  {detail.zoning && <DetailRow icon={<Building2 size={13} />} label="Zoning" value={detail.zoning} />}
                  {(detail.latitude && detail.longitude) && (
                    <DetailRow icon={<MapPin size={13} />} label="Coordinates" value={`${detail.latitude}, ${detail.longitude}`} />
                  )}
                </div>
              </div>

              {/* Created */}
              <div className="px-6 py-4">
                <p className="text-xs text-gray-400">Listed {new Date(detail.created_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' })}</p>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Lightbox */}
      {lightbox && (
        <div
          className="fixed inset-0 z-[100] bg-black/90 flex items-center justify-center"
          onClick={() => setLightbox(null)}
        >
          <button onClick={() => setLightbox(null)} className="absolute top-4 right-4 w-9 h-9 flex items-center justify-center rounded-full bg-white/10 hover:bg-white/20 text-white transition-colors">
            <X size={18} />
          </button>
          {lightbox.images.length > 1 && (
            <>
              <button
                onClick={e => { e.stopPropagation(); setLightbox(lb => lb ? { ...lb, index: (lb.index - 1 + lb.images.length) % lb.images.length } : null) }}
                className="absolute left-4 w-9 h-9 flex items-center justify-center rounded-full bg-white/10 hover:bg-white/20 text-white transition-colors"
              >
                <ChevronLeft size={20} />
              </button>
              <button
                onClick={e => { e.stopPropagation(); setLightbox(lb => lb ? { ...lb, index: (lb.index + 1) % lb.images.length } : null) }}
                className="absolute right-4 w-9 h-9 flex items-center justify-center rounded-full bg-white/10 hover:bg-white/20 text-white transition-colors"
              >
                <ChevronRight size={20} />
              </button>
            </>
          )}
          <img
            src={lightbox.images[lightbox.index]}
            alt=""
            className="max-h-[90vh] max-w-[90vw] object-contain rounded-lg shadow-2xl"
            onClick={e => e.stopPropagation()}
          />
          {lightbox.images.length > 1 && (
            <div className="absolute bottom-4 left-1/2 -translate-x-1/2 flex gap-1.5">
              {lightbox.images.map((_, i) => (
                <button
                  key={i}
                  onClick={e => { e.stopPropagation(); setLightbox(lb => lb ? { ...lb, index: i } : null) }}
                  className={`w-1.5 h-1.5 rounded-full transition-colors ${i === lightbox.index ? 'bg-white' : 'bg-white/40'}`}
                />
              ))}
            </div>
          )}
        </div>
      )}

      {/* Slide-over panel */}
      {modal && (
        <div className="fixed inset-0 z-50 flex">
          {/* Backdrop */}
          <div className="flex-1 bg-black/30" onClick={() => setModal(null)} />

          {/* Panel */}
          <div className="w-[520px] bg-white flex flex-col shadow-2xl border-l border-gray-200 h-full">

            {/* Header */}
            <div className="flex items-center justify-between px-6 py-4 border-b border-gray-200 flex-shrink-0">
              <div>
                <h2 className="text-sm font-semibold text-gray-900">{modal === 'add' ? 'Add new property' : 'Edit property'}</h2>
                <p className="text-xs text-gray-400 mt-0.5">Fill in the details below to {modal === 'add' ? 'create a listing' : 'update this listing'}</p>
              </div>
              <button onClick={() => setModal(null)} className="w-7 h-7 flex items-center justify-center rounded-md hover:bg-gray-100 text-gray-400 hover:text-gray-700 transition-colors">
                <X size={16} />
              </button>
            </div>

            {/* Scrollable body */}
            <div className="flex-1 overflow-y-auto">

              {/* Photos */}
              <Section title="Photos" description="Upload property images. First image is the cover.">
                <input ref={fileInputRef} type="file" accept="image/*" multiple className="hidden" onChange={e => handleImageUpload(e.target.files)} />
                {(form.images ?? []).length > 0 && (
                  <div className="flex flex-wrap gap-2 mb-3">
                    {(form.images as string[]).map((url: string, i: number) => (
                      <div key={i} className="relative group w-20 h-20 rounded-lg overflow-hidden border border-gray-200">
                        <img src={url} alt="" className="w-full h-full object-cover" />
                        <button onClick={() => removeImage(url)} className="absolute inset-0 bg-black/50 text-white opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                          <X size={14} />
                        </button>
                        {i === 0 && <span className="absolute bottom-1 left-1 text-[9px] bg-[#3ECF8E] text-white px-1 py-0.5 rounded font-semibold">Cover</span>}
                      </div>
                    ))}
                  </div>
                )}
                <button type="button" onClick={() => fileInputRef.current?.click()} disabled={uploading}
                  className="w-full border border-dashed border-gray-300 rounded-lg py-5 flex flex-col items-center gap-1.5 text-gray-400 hover:border-[#3ECF8E] hover:text-[#3ECF8E] transition-colors disabled:opacity-50">
                  {uploading
                    ? <><Upload size={18} className="animate-bounce" /><span className="text-xs">Uploading…</span></>
                    : <><ImagePlus size={18} /><span className="text-xs font-medium">Click to upload photos</span><span className="text-[11px] text-gray-300">PNG, JPG, WEBP</span></>
                  }
                </button>
              </Section>

              {/* Basic info */}
              <Section title="Basic information" description="Title, type and listing details.">
                <Field label="Title" value={form.title} onChange={v => setForm((f:any)=>({...f,title:v}))} />
                <Field label="Description" value={form.description} onChange={v => setForm((f:any)=>({...f,description:v}))} />
                <div className="grid grid-cols-2 gap-3">
                  <Field label="Property type" value={form.type} onChange={v => setForm((f:any)=>({...f,type:v}))} options={[{value:'apartment',label:'Apartment'},{value:'house',label:'Individual House'},{value:'villa',label:'Villa'},{value:'land',label:'Land'}]} />
                  <Field label="Listing type" value={form.listing_type} onChange={v => setForm((f:any)=>({...f,listing_type:v}))} options={[{value:'sale',label:'For Sale'},{value:'lease',label:'For Lease'}]} />
                  <Field label="Status" value={form.status} onChange={v => setForm((f:any)=>({...f,status:v}))} options={['active','pending','sold','leased'].map(v=>({value:v,label:v.charAt(0).toUpperCase()+v.slice(1)}))} />
                  <Field label="Contact phone" value={form.contact_phone} onChange={v => setForm((f:any)=>({...f,contact_phone:v}))} />
                </div>
                <label className="flex items-center gap-2.5 cursor-pointer mt-1">
                  <input type="checkbox" checked={form.featured} onChange={e => setForm((f:any)=>({...f,featured:e.target.checked}))} className="w-4 h-4 accent-[#3ECF8E]" />
                  <div>
                    <p className="text-sm text-gray-700 font-medium">Featured listing</p>
                    <p className="text-xs text-gray-400">Shown at the top of search results</p>
                  </div>
                </label>
              </Section>

              {/* Pricing */}
              <Section title="Pricing & size" description="Set the price and property dimensions.">
                <div className="grid grid-cols-3 gap-3">
                  <div className="col-span-2"><Field label="Price (₹)" value={form.price} onChange={v => setForm((f:any)=>({...f,price:v}))} type="number" /></div>
                  <Field label="Per" value={form.price_unit} onChange={v => setForm((f:any)=>({...f,price_unit:v}))} options={['total','sqft','month'].map(v=>({value:v,label:v}))} />
                </div>
                <Field label="Size (sq ft)" value={form.size} onChange={v => setForm((f:any)=>({...f,size:v}))} type="number" />
              </Section>

              {/* Location */}
              <Section title="Location" description="Property address and coordinates.">
                <Field label="Street address" value={form.address} onChange={v => setForm((f:any)=>({...f,address:v}))} />
                <div className="grid grid-cols-3 gap-3">
                  <div className="col-span-2"><Field label="City" value={form.city} onChange={v => setForm((f:any)=>({...f,city:v}))} /></div>
                  <Field label="State" value={form.state} onChange={v => setForm((f:any)=>({...f,state:v}))} />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <Field label="ZIP code" value={form.zip} onChange={v => setForm((f:any)=>({...f,zip:v}))} />
                  <div />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <Field label="Latitude" value={form.latitude} onChange={v => setForm((f:any)=>({...f,latitude:v}))} type="number" />
                  <Field label="Longitude" value={form.longitude} onChange={v => setForm((f:any)=>({...f,longitude:v}))} type="number" />
                </div>
              </Section>

              {/* Amenities */}
              <Section title="Amenities" description="Add features like parking, gym, pool, etc.">
                <div className="flex gap-2 mb-3">
                  <input
                    type="text"
                    placeholder="e.g. Swimming Pool"
                    value={amenityInput}
                    onChange={e => setAmenityInput(e.target.value)}
                    onKeyDown={(e: KeyboardEvent<HTMLInputElement>) => {
                      if (e.key === 'Enter') {
                        e.preventDefault()
                        const val = amenityInput.trim()
                        if (val && !(form.features ?? []).includes(val)) {
                          setForm((f: any) => ({ ...f, features: [...(f.features ?? []), val] }))
                          setAmenityInput('')
                        }
                      }
                    }}
                    className="flex-1 text-sm border border-gray-200 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-primary/30"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      const val = amenityInput.trim()
                      if (val && !(form.features ?? []).includes(val)) {
                        setForm((f: any) => ({ ...f, features: [...(f.features ?? []), val] }))
                        setAmenityInput('')
                      }
                    }}
                    className="px-3 py-2 text-sm font-medium bg-[#3ECF8E] text-white rounded-lg hover:bg-[#2db97d] transition-colors"
                  >
                    Add
                  </button>
                </div>
                {(form.features ?? []).length > 0 && (
                  <div className="flex flex-wrap gap-2">
                    {(form.features as string[]).map((f: string, i: number) => (
                      <span key={i} className="flex items-center gap-1.5 bg-gray-100 text-gray-700 text-xs font-medium px-2.5 py-1.5 rounded-full">
                        {f}
                        <button
                          type="button"
                          onClick={() => setForm((fm: any) => ({ ...fm, features: fm.features.filter((_: string, j: number) => j !== i) }))}
                          className="text-gray-400 hover:text-red-500 transition-colors"
                        >
                          <X size={11} />
                        </button>
                      </span>
                    ))}
                  </div>
                )}
                {(form.features ?? []).length === 0 && (
                  <p className="text-xs text-gray-400">No amenities added yet. Type and press Enter or click Add.</p>
                )}
              </Section>

              {/* Details */}
              <Section title="Additional details" description="Optional property specifications." last>
                <div className="grid grid-cols-3 gap-3">
                  <Field label="Parking spaces" value={form.parking_spaces} onChange={v => setForm((f:any)=>({...f,parking_spaces:v}))} type="number" />
                  <Field label="Year built" value={form.year_built} onChange={v => setForm((f:any)=>({...f,year_built:v}))} type="number" />
                  <Field label="Zoning" value={form.zoning} onChange={v => setForm((f:any)=>({...f,zoning:v}))} />
                </div>
              </Section>
            </div>

            {/* Footer */}
            <div className="px-6 py-4 border-t border-gray-200 flex items-center justify-end gap-2 flex-shrink-0 bg-gray-50">
              <button onClick={() => setModal(null)} className="px-3.5 py-2 text-sm text-gray-600 hover:bg-gray-100 rounded-md transition-colors">
                Cancel
              </button>
              <button onClick={save} disabled={saving} className="px-4 py-2 text-sm font-medium bg-[#3ECF8E] text-white rounded-md hover:bg-[#2db97d] disabled:opacity-60 transition-colors">
                {saving ? 'Saving…' : modal === 'add' ? 'Create property' : 'Save changes'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

function Field({ label, value, onChange, type = 'text', options }: {
  label: string; value: any; onChange: (v: string) => void; type?: string; options?: { value: string; label: string }[]
}) {
  const inputCls = 'w-full border border-gray-200 rounded-lg px-3 py-2 text-sm text-gray-900 placeholder-gray-300 focus:outline-none focus:ring-2 focus:ring-[#3ECF8E]/30 focus:border-[#3ECF8E] transition-colors'
  return (
    <div>
      <label className="block text-xs font-semibold text-gray-500 mb-1">{label}</label>
      {options ? (
        <Dropdown options={options} value={value ?? ''} onChange={onChange} />
      ) : (
        <input type={type} className={inputCls} value={value ?? ''} onChange={e => onChange(e.target.value)} />
      )}
    </div>
  )
}

function Dropdown({ options, value, onChange }: {
  options: { value: string; label: string }[]; value: string; onChange: (v: string) => void
}) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const selected = options.find(o => o.value === value)

  // Close on outside click
  useEffect(() => {
    function handle(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false)
    }
    if (open) document.addEventListener('mousedown', handle)
    return () => document.removeEventListener('mousedown', handle)
  }, [open])

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen(o => !o)}
        className={`w-full flex items-center justify-between border rounded-lg px-3 py-2 text-sm transition-colors text-left ${
          open
            ? 'border-[#3ECF8E] ring-2 ring-[#3ECF8E]/30 bg-white'
            : 'border-gray-200 bg-white hover:border-gray-300'
        }`}
      >
        <span className={selected ? 'text-gray-900' : 'text-gray-400'}>
          {selected?.label ?? 'Select…'}
        </span>
        <ChevronDown size={14} className={`text-gray-400 transition-transform flex-shrink-0 ml-2 ${open ? 'rotate-180' : ''}`} />
      </button>

      {open && (
        <div className="absolute z-50 mt-1 w-full bg-white border border-gray-200 rounded-lg shadow-lg overflow-hidden">
          {options.map(o => (
            <button
              key={o.value}
              type="button"
              onClick={() => { onChange(o.value); setOpen(false) }}
              className={`w-full flex items-center justify-between px-3 py-2 text-sm text-left transition-colors ${
                o.value === value
                  ? 'bg-[#3ECF8E]/10 text-[#3ECF8E] font-medium'
                  : 'text-gray-700 hover:bg-gray-50'
              }`}
            >
              {o.label}
              {o.value === value && <Check size={13} className="text-[#3ECF8E] flex-shrink-0" />}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

function Section({ title, description, children, last }: { title: string; description?: string; children: React.ReactNode; last?: boolean }) {
  return (
    <div className={`px-6 py-5 space-y-3 ${!last ? 'border-b border-gray-100' : ''}`}>
      <div className="mb-1">
        <p className="text-xs font-semibold text-gray-900">{title}</p>
        {description && <p className="text-[11px] text-gray-400 mt-0.5">{description}</p>}
      </div>
      {children}
    </div>
  )
}

function DetailRow({ icon, label, value }: { icon: React.ReactNode; label: string; value: any }) {
  return (
    <div className="flex items-center gap-2.5 text-sm">
      <span className="text-gray-400 flex-shrink-0">{icon}</span>
      <span className="text-gray-400 w-24 text-xs flex-shrink-0">{label}</span>
      <span className="text-gray-800 font-medium">{value}</span>
    </div>
  )
}

function TypeBadge({ type }: { type: string }) {
  const map: Record<string, string> = {
    apartment: 'bg-blue-50 text-blue-700 border border-blue-200',
    house:     'bg-purple-50 text-purple-700 border border-purple-200',
    villa:     'bg-orange-50 text-orange-700 border border-orange-200',
    land:      'bg-green-50 text-green-700 border border-green-200',
  }
  return <span className={`inline-flex px-1.5 py-0.5 rounded text-[10px] font-medium capitalize ${map[type] ?? 'bg-gray-100 text-gray-600 border border-gray-200'}`}>{type}</span>
}

function StatusBadge({ status }: { status: string }) {
  const map: Record<string, string> = {
    active:  'bg-green-50 text-green-700 border border-green-200',
    pending: 'bg-amber-50 text-amber-700 border border-amber-200',
    sold:    'bg-gray-100 text-gray-500 border border-gray-200',
    leased:  'bg-purple-50 text-purple-700 border border-purple-200',
  }
  return <span className={`inline-flex px-1.5 py-0.5 rounded text-[10px] font-medium capitalize ${map[status] ?? 'bg-gray-100 text-gray-500 border border-gray-200'}`}>{status}</span>
}
