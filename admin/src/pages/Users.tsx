import { useCallback, useEffect, useRef, useState } from 'react'
import { supabase, supabaseAdmin } from '../lib/supabase'
import { resizeImage } from '../lib/imageResize'
import { typeLabel } from '../lib/propertyTypes'
import {
  Search, Mail, ShieldCheck, ChevronDown, ChevronUp,
  Building2, MapPin, X, Car, Calendar, Tag, Star, Pencil, Check, Upload, ImagePlus, Phone, Bookmark, Eye, MessageSquare
} from 'lucide-react'

export default function Users() {
  const [rows, setRows] = useState<any[]>([])
  const [listingCounts, setListingCounts] = useState<Record<string, number>>({})
  const [inquiryPhones, setInquiryPhones] = useState<Record<string, string[]>>({})
  const [search, setSearch] = useState('')
  const [suggestions, setSuggestions] = useState<any[]>([])
  const [showSuggestions, setShowSuggestions] = useState(false)
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const [loading, setLoading] = useState(true)
  const [expanded, setExpanded] = useState<string | null>(null)
  const [listings, setListings] = useState<any[]>([])
  const [listingsLoading, setListingsLoading] = useState(false)
  const [favorites, setFavorites] = useState<any[]>([])
  const [favoritesLoading, setFavoritesLoading] = useState(false)
  const [recentViews, setRecentViews] = useState<any[]>([])
  const [recentViewsLoading, setRecentViewsLoading] = useState(false)
  const [detail, setDetail] = useState<any>(null)
  const [editing, setEditing] = useState(false)
  const [form, setForm] = useState<any>(null)
  const [saving, setSaving] = useState(false)
  const [uploading, setUploading] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)

  async function load(q = '') {
    setLoading(true)
    let query = supabase.from('profiles').select('*').order('created_at', { ascending: false })
    if (q) query = query.or(`name.ilike.%${q}%,email.ilike.%${q}%,phone.ilike.%${q}%`)
    // Inquiries are RLS-restricted, so the service-role client is needed to see
    // every user's. Newest first so each user's list reads most-recent-first.
    const [{ data: users }, { data: props }, { data: inqs, error: inqErr }] = await Promise.all([
      query,
      supabase.from('properties').select('user_id'),
      supabaseAdmin.from('inquiries').select('user_id, phone')
        .not('phone', 'is', null).not('user_id', 'is', null)
        .order('created_at', { ascending: false }),
    ])
    if (inqErr) console.error('Inquiry phones load error:', inqErr)
    setRows(users ?? [])
    const counts: Record<string, number> = {}
    for (const p of props ?? []) counts[p.user_id] = (counts[p.user_id] ?? 0) + 1
    setListingCounts(counts)
    // Distinct numbers per user, most recent first.
    const phones: Record<string, string[]> = {}
    for (const i of inqs ?? []) {
      const p = i.phone?.trim()
      if (!p) continue
      const list = phones[i.user_id] ??= []
      if (!list.includes(p)) list.push(p)
    }
    setInquiryPhones(phones)
    setLoading(false)
  }

  const fetchSuggestions = useCallback(async (q: string) => {
    if (!q.trim()) { setSuggestions([]); return }
    const { data } = await supabase
      .from('profiles')
      .select('id, name, email, phone, avatar, role')
      .or(`name.ilike.%${q}%,email.ilike.%${q}%,phone.ilike.%${q}%`)
      .limit(5)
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

  async function toggle(u: any) {
    if (expanded === u.id) { setExpanded(null); return }
    setExpanded(u.id)
    if (!u.id) { setListings([]); setFavorites([]); setRecentViews([]); return }

    setListingsLoading(true)
    setFavoritesLoading(true)
    setRecentViewsLoading(true)

    const [{ data: listingsData }, { data: favData, error: favErr }, { data: viewsData, error: viewsErr }] = await Promise.all([
      supabase
        .from('properties').select('*')
        .eq('user_id', u.id)
        .not('user_id', 'is', null)
        .order('created_at', { ascending: false }),
      // Favorites/views are per-user RLS-restricted tables — must use service role to view other users' rows
      supabaseAdmin
        .from('saved_properties').select('saved_at, property:properties(*)')
        .eq('user_id', u.id)
        .order('saved_at', { ascending: false }),
      supabaseAdmin
        .from('property_views').select('viewed_at, property:properties(*)')
        .eq('user_id', u.id)
        .order('viewed_at', { ascending: false })
        .limit(10),
    ])
    if (favErr) console.error('Favorites load error:', favErr)
    if (viewsErr) console.error('Recent views load error:', viewsErr)

    setListings(listingsData ?? [])
    setListingsLoading(false)
    setFavorites((favData ?? []).filter((f: any) => f.property))
    setFavoritesLoading(false)
    setRecentViews((viewsData ?? []).filter((v: any) => v.property))
    setRecentViewsLoading(false)
  }

  function openDetail(p: any) {
    setDetail(p)
    setEditing(false)
    setForm(null)
  }

  function startEdit() {
    setForm({ ...detail })
    setEditing(true)
  }

  async function uploadImages(files: FileList) {
    setUploading(true)
    const urls: string[] = []
    for (const original of Array.from(files)) {
      // Downscale + re-encode before upload — see lib/imageResize.ts
      const file = (await resizeImage(original)).file
      const ext = file.name.split('.').pop()
      const path = `properties/${Date.now()}-${Math.random().toString(36).slice(2)}.${ext}`
      const { error } = await supabase.storage.from('property-images').upload(path, file, { contentType: file.type })
      if (!error) {
        const { data } = supabase.storage.from('property-images').getPublicUrl(path)
        urls.push(data.publicUrl)
      }
    }
    setForm((f: any) => ({ ...f, images: [...(f.images ?? []), ...urls] }))
    setUploading(false)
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
    }
    const { error } = await supabase.from('properties').update(payload).eq('id', form.id)
    setSaving(false)
    if (error) { alert(`Failed to save: ${error.message}`); return }
    setDetail(payload)
    setListings(prev => prev.map(p => p.id === payload.id ? payload : p))
    setEditing(false)
  }

  const sf = (k: string, v: any) => setForm((f: any) => ({ ...f, [k]: v }))

  return (
    <div className="p-8">
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-gray-900">Users</h1>
        <p className="text-gray-500 mt-1">{rows.length} registered users</p>
      </div>

      <div className="relative mb-5">
        <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 z-10" />
        <input
          className="w-full pl-9 pr-8 py-2.5 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-primary/30"
          placeholder="Search by name, email or phone…"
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
            {suggestions.map(u => (
              <button
                key={u.id}
                onMouseDown={() => applySearch(u.name ?? u.email ?? '')}
                className="w-full flex items-center gap-3 px-4 py-2.5 hover:bg-gray-50 transition-colors text-left"
              >
                {u.avatar ? (
                  <img src={u.avatar} alt={u.name} className="w-8 h-8 rounded-full object-cover flex-shrink-0" />
                ) : (
                  <div className="w-8 h-8 rounded-full bg-primary/10 flex items-center justify-center flex-shrink-0">
                    <span className="text-primary font-bold text-xs">{(u.name ?? 'U')[0]}</span>
                  </div>
                )}
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium text-gray-900 truncate">{u.name ?? '—'}</p>
                  <div className="flex items-center gap-2 text-xs text-gray-400">
                    {u.email && <span className="flex items-center gap-1"><Mail size={10} />{u.email}</span>}
                    {u.phone && <span className="flex items-center gap-1"><Phone size={10} />{u.phone}</span>}
                  </div>
                </div>
                <RoleBadge role={u.role} />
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

      <div className="space-y-3">
        {loading ? (
          <div className="py-20 text-center text-gray-400">Loading…</div>
        ) : rows.length === 0 ? (
          <div className="py-20 text-center text-gray-400">No users found</div>
        ) : rows.map(u => (
          <div key={u.id} className="bg-white rounded-2xl shadow-sm border border-gray-100">
            <div
              className="flex items-center justify-between px-6 py-4 cursor-pointer hover:bg-gray-50 transition-colors"
              onClick={() => toggle(u)}
            >
              <div className="flex items-center gap-4">
                {u.avatar ? (
                  <img src={u.avatar} alt={u.name} className="w-10 h-10 rounded-full object-cover flex-shrink-0" />
                ) : (
                  <div className="w-10 h-10 rounded-full bg-primary/10 flex items-center justify-center flex-shrink-0">
                    <span className="text-primary font-bold text-sm">{(u.name ?? 'U')[0]}</span>
                  </div>
                )}
                <div>
                  <p className="font-semibold text-gray-900 text-sm">{u.name ?? '—'}</p>
                  <div className="flex items-center gap-2 mt-0.5 flex-wrap">
                    <div className="flex items-center gap-1 text-xs text-gray-400">
                      <Mail size={11} />{u.email ?? '—'}
                    </div>
                    <span className="text-gray-200">·</span>
                    <div className="flex items-center gap-1 text-xs text-gray-400">
                      <Phone size={11} />
                      {u.phone ?? '—'}
                    </div>
                    <span className="text-gray-200">·</span>
                    <div className="flex items-center gap-1 text-xs text-gray-400">
                      <MessageSquare size={11} />
                      {(inquiryPhones[u.id] ?? []).join(', ') || '—'}
                    </div>
                    <span className="text-gray-200">·</span>
                    <RoleBadge role={u.role} />
                    <span className="text-gray-200">·</span>
                    {listingCounts[u.id]
                      ? <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-[#3ECF8E]/10 text-[#3ECF8E] border border-[#3ECF8E]/20">{listingCounts[u.id]} listing{listingCounts[u.id] !== 1 ? 's' : ''}</span>
                      : <span className="text-[10px] text-gray-300">0 listings</span>}
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-3">
                <span className="text-xs text-gray-400">
                  {u.created_at ? new Date(u.created_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '—'}
                </span>
                {expanded === u.id ? <ChevronUp size={16} className="text-gray-400" /> : <ChevronDown size={16} className="text-gray-400" />}
              </div>
            </div>

            {expanded === u.id && (
              <div className="px-6 pb-5 border-t border-gray-50 pt-4">
                <p className="text-xs font-semibold text-gray-400 uppercase tracking-wider mb-3">Listings</p>
                {listingsLoading ? (
                  <div className="space-y-2">{[...Array(2)].map((_, i) => <div key={i} className="h-16 rounded-xl bg-gray-100 animate-pulse" />)}</div>
                ) : listings.length === 0 ? (
                  <div className="flex items-center gap-2 text-sm text-gray-400 py-2">
                    <Building2 size={16} className="text-gray-300" /> No listings posted yet
                  </div>
                ) : (
                  <div className="space-y-2">
                    {listings.map(p => (
                      <div
                        key={p.id}
                        onClick={e => { e.stopPropagation(); openDetail(p) }}
                        className="flex gap-3 p-3 rounded-xl border border-gray-100 hover:border-[#3ECF8E]/40 hover:bg-gray-50 transition-all cursor-pointer"
                      >
                        {(p.images ?? [])[0] ? (
                          <img src={p.images[0]} alt={p.title} className="w-14 h-14 rounded-lg object-cover flex-shrink-0" />
                        ) : (
                          <div className="w-14 h-14 rounded-lg bg-gray-100 flex items-center justify-center flex-shrink-0">
                            <Building2 size={18} className="text-gray-300" />
                          </div>
                        )}
                        <div className="flex-1 min-w-0">
                          <p className="text-sm font-semibold text-gray-900 truncate">{p.title}</p>
                          {p.city && <div className="flex items-center gap-1 text-xs text-gray-400 mt-0.5"><MapPin size={10} />{p.city}</div>}
                          <div className="flex items-center gap-2 mt-1">
                            <span className="text-xs font-semibold text-gray-700">₹{Number(p.price).toLocaleString('en-IN')}</span>
                            <StatusBadge status={p.status} />
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                <p className="text-xs font-semibold text-gray-400 uppercase tracking-wider mb-3 mt-5">Saved Properties</p>
                <MiniPropertyList
                  loading={favoritesLoading}
                  items={favorites}
                  getProperty={f => f.property}
                  getTimestamp={f => f.saved_at}
                  emptyIcon={<Bookmark size={16} className="text-gray-300" />}
                  emptyLabel="No saved properties yet"
                  onSelect={openDetail}
                />

                <p className="text-xs font-semibold text-gray-400 uppercase tracking-wider mb-3 mt-5">Recently Visited</p>
                <MiniPropertyList
                  loading={recentViewsLoading}
                  items={recentViews}
                  getProperty={v => v.property}
                  getTimestamp={v => v.viewed_at}
                  emptyIcon={<Eye size={16} className="text-gray-300" />}
                  emptyLabel="No properties viewed yet"
                  onSelect={openDetail}
                />
              </div>
            )}
          </div>
        ))}
      </div>

      {/* Property detail / edit slide-over */}
      {detail && (
        <div className="fixed inset-0 z-50 flex">
          <div className="flex-1 bg-black/30" onClick={() => { setDetail(null); setEditing(false) }} />
          <div className="w-[520px] bg-white flex flex-col shadow-2xl border-l border-gray-200 h-full">

            {/* Header */}
            <div className="flex items-center justify-between px-6 py-4 border-b border-gray-200 flex-shrink-0">
              <div className="flex items-center gap-2">
                <TypeBadge type={detail.type} />
                <StatusBadge status={detail.status} />
                {detail.featured && <span className="flex items-center gap-1 text-xs text-amber-500 font-semibold"><Star size={11} className="fill-amber-400" />Featured</span>}
              </div>
              <div className="flex items-center gap-1">
                {!editing ? (
                  <button onClick={startEdit} className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-gray-600 hover:bg-gray-100 rounded-md transition-colors">
                    <Pencil size={12} /> Edit
                  </button>
                ) : (
                  <button onClick={() => setEditing(false)} className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-gray-500 hover:bg-gray-100 rounded-md transition-colors">
                    Cancel
                  </button>
                )}
                <button onClick={() => { setDetail(null); setEditing(false) }} className="w-7 h-7 flex items-center justify-center rounded-md hover:bg-gray-100 text-gray-400 hover:text-gray-700">
                  <X size={16} />
                </button>
              </div>
            </div>

            {/* Body */}
            <div className="flex-1 overflow-y-auto">
              {!editing ? (
                /* ── VIEW MODE ── */
                <>
                  {(detail.images ?? []).length > 0 && (
                    <div className="bg-gray-100">
                      <div className="h-52 w-full overflow-hidden">
                        <img src={detail.images[0]} alt={detail.title} className="w-full h-full object-cover" />
                      </div>
                      {detail.images.length > 1 && (
                        <div className="flex gap-1.5 p-2 overflow-x-auto bg-gray-50 border-b border-gray-100">
                          {detail.images.map((url: string, i: number) => (
                            <img key={i} src={url} alt=""
                              className={`w-16 h-16 flex-shrink-0 rounded-md object-cover cursor-pointer transition-all ${i === 0 ? 'ring-2 ring-[#3ECF8E]' : 'opacity-70 hover:opacity-100'}`}
                              onClick={() => { const imgs = [...detail.images]; imgs.splice(i, 1); imgs.unshift(url); setDetail({ ...detail, images: imgs }) }}
                            />
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                  <div className="px-6 py-5 border-b border-gray-100">
                    <h2 className="text-base font-semibold text-gray-900 mb-1">{detail.title}</h2>
                    {detail.address && (
                      <div className="flex items-start gap-1.5 text-sm text-gray-500">
                        <MapPin size={13} className="mt-0.5 flex-shrink-0 text-gray-400" />
                        <span>{detail.address}, {detail.city}{detail.state ? `, ${detail.state}` : ''} {detail.zip ?? ''}</span>
                      </div>
                    )}
                  </div>
                  <div className="grid grid-cols-3 divide-x divide-gray-100 border-b border-gray-100">
                    <div className="px-5 py-4">
                      <p className="text-[10px] font-semibold text-gray-400 uppercase tracking-wider mb-1">Price</p>
                      <p className="text-sm font-bold text-gray-900">₹{Number(detail.price).toLocaleString('en-IN')}</p>
                      <p className="text-xs text-gray-400">per {detail.price_unit}</p>
                    </div>
                    <div className="px-5 py-4">
                      <p className="text-[10px] font-semibold text-gray-400 uppercase tracking-wider mb-1">Size</p>
                      <p className="text-sm font-bold text-gray-900">{detail.size ? Number(detail.size).toLocaleString('en-IN') : '—'}</p>
                      <p className="text-xs text-gray-400">sq ft</p>
                    </div>
                    <div className="px-5 py-4">
                      <p className="text-[10px] font-semibold text-gray-400 uppercase tracking-wider mb-1">Listing</p>
                      <p className="text-sm font-bold text-gray-900">{detail.listing_type === 'lease' ? 'For Lease' : 'For Sale'}</p>
                    </div>
                  </div>
                  {detail.description && (
                    <div className="px-6 py-5 border-b border-gray-100">
                      <p className="text-[10px] font-semibold text-gray-400 uppercase tracking-wider mb-2">Description</p>
                      <p className="text-sm text-gray-600 leading-relaxed whitespace-pre-line">{detail.description}</p>
                    </div>
                  )}
                  <div className="px-6 py-5 border-b border-gray-100">
                    <p className="text-[10px] font-semibold text-gray-400 uppercase tracking-wider mb-3">Details</p>
                    <div className="space-y-2.5">
                      {detail.contact_phone && <DetailRow icon={<Tag size={13} />} label="Contact" value={detail.contact_phone} />}
                      {detail.parking_spaces && <DetailRow icon={<Car size={13} />} label="Parking" value={`${detail.parking_spaces} spaces`} />}
                      {detail.year_built && <DetailRow icon={<Calendar size={13} />} label="Year built" value={detail.year_built} />}
                    </div>
                  </div>
                  <div className="px-6 py-4">
                    <p className="text-xs text-gray-400">Listed {new Date(detail.created_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' })}</p>
                  </div>
                </>
              ) : (
                /* ── EDIT MODE ── */
                <div className="divide-y divide-gray-100">
                  {/* Photos */}
                  <div className="px-6 py-5 space-y-3">
                    <p className="text-xs font-semibold text-gray-900">Photos</p>
                    <input ref={fileRef} type="file" accept="image/*" multiple className="hidden" onChange={e => e.target.files && uploadImages(e.target.files)} />
                    {(form.images ?? []).length > 0 && (
                      <div className="flex flex-wrap gap-2">
                        {(form.images as string[]).map((url: string, i: number) => (
                          <div key={i} className="relative group w-20 h-20 rounded-lg overflow-hidden border border-gray-200">
                            <img src={url} alt="" className="w-full h-full object-cover" />
                            <button onClick={() => sf('images', form.images.filter((_: string, j: number) => j !== i))}
                              className="absolute inset-0 bg-black/50 text-white opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                              <X size={14} />
                            </button>
                            {i === 0 && <span className="absolute bottom-1 left-1 text-[9px] bg-[#3ECF8E] text-white px-1 py-0.5 rounded font-semibold">Cover</span>}
                          </div>
                        ))}
                      </div>
                    )}
                    <button type="button" onClick={() => fileRef.current?.click()} disabled={uploading}
                      className="w-full border border-dashed border-gray-300 rounded-lg py-4 flex flex-col items-center gap-1 text-gray-400 hover:border-[#3ECF8E] hover:text-[#3ECF8E] transition-colors disabled:opacity-50">
                      {uploading ? <><Upload size={16} className="animate-bounce" /><span className="text-xs">Uploading…</span></>
                        : <><ImagePlus size={16} /><span className="text-xs font-medium">Add photos</span></>}
                    </button>
                  </div>

                  {/* Basic */}
                  <div className="px-6 py-5 space-y-3">
                    <p className="text-xs font-semibold text-gray-900">Basic information</p>
                    <EF label="Title" value={form.title} onChange={v => sf('title', v)} />
                    <EF label="Description" value={form.description} onChange={v => sf('description', v)} textarea />
                    <div className="grid grid-cols-2 gap-3">
                      <EF label="Type" value={form.type} onChange={v => sf('type', v)} options={['apartment','house','villa','land','orr_plot','commercial']} />
                      <EF label="Listing type" value={form.listing_type} onChange={v => sf('listing_type', v)} options={['sale','lease']} />
                      <EF label="Status" value={form.status} onChange={v => sf('status', v)} options={['active','pending','sold','leased']} />
                    </div>
                    <EF label="Contact phone" value={form.contact_phone} onChange={v => sf('contact_phone', v)} />
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input type="checkbox" checked={form.featured ?? false} onChange={e => sf('featured', e.target.checked)} className="w-4 h-4 accent-[#3ECF8E]" />
                      <span className="text-sm text-gray-700 font-medium">Featured listing</span>
                    </label>
                  </div>

                  {/* Pricing */}
                  <div className="px-6 py-5 space-y-3">
                    <p className="text-xs font-semibold text-gray-900">Pricing & size</p>
                    <div className="grid grid-cols-3 gap-3">
                      <div className="col-span-2"><EF label="Price (₹)" value={form.price} onChange={v => sf('price', v)} type="number" /></div>
                      <EF label="Per" value={form.price_unit} onChange={v => sf('price_unit', v)} options={['total','sqft','month']} />
                    </div>
                    <EF label="Size (sq ft)" value={form.size} onChange={v => sf('size', v)} type="number" />
                  </div>

                  {/* Location */}
                  <div className="px-6 py-5 space-y-3">
                    <p className="text-xs font-semibold text-gray-900">Location</p>
                    <EF label="Street address" value={form.address} onChange={v => sf('address', v)} />
                    <div className="grid grid-cols-3 gap-3">
                      <div className="col-span-2"><EF label="City" value={form.city} onChange={v => sf('city', v)} /></div>
                      <EF label="State" value={form.state} onChange={v => sf('state', v)} />
                    </div>
                    <EF label="ZIP" value={form.zip} onChange={v => sf('zip', v)} />
                  </div>
                </div>
              )}
            </div>

            {/* Footer (edit mode only) */}
            {editing && (
              <div className="px-6 py-4 border-t border-gray-200 flex items-center justify-end gap-2 flex-shrink-0 bg-gray-50">
                <button onClick={() => setEditing(false)} className="px-3.5 py-2 text-sm text-gray-600 hover:bg-gray-100 rounded-md transition-colors">
                  Cancel
                </button>
                <button onClick={save} disabled={saving} className="flex items-center gap-1.5 px-4 py-2 text-sm font-medium bg-[#3ECF8E] text-white rounded-md hover:bg-[#2db97d] disabled:opacity-60 transition-colors">
                  {saving ? 'Saving…' : <><Check size={14} /> Save changes</>}
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  )
}

function MiniPropertyList<T>({ loading, items, getProperty, getTimestamp, emptyIcon, emptyLabel, onSelect }: {
  loading: boolean
  items: T[]
  getProperty: (item: T) => any
  getTimestamp: (item: T) => string
  emptyIcon: React.ReactNode
  emptyLabel: string
  onSelect: (p: any) => void
}) {
  if (loading) {
    return <div className="space-y-2 mb-1">{[...Array(2)].map((_, i) => <div key={i} className="h-16 rounded-xl bg-gray-100 animate-pulse" />)}</div>
  }
  if (items.length === 0) {
    return (
      <div className="flex items-center gap-2 text-sm text-gray-400 py-2 mb-1">
        {emptyIcon} {emptyLabel}
      </div>
    )
  }
  return (
    <div className="space-y-2 mb-1">
      {items.map((item, i) => {
        const p = getProperty(item)
        return (
          <div
            key={p.id ?? i}
            onClick={e => { e.stopPropagation(); onSelect(p) }}
            className="flex gap-3 p-3 rounded-xl border border-gray-100 hover:border-[#3ECF8E]/40 hover:bg-gray-50 transition-all cursor-pointer"
          >
            {(p.images ?? [])[0] ? (
              <img src={p.images[0]} alt={p.title} className="w-14 h-14 rounded-lg object-cover flex-shrink-0" />
            ) : (
              <div className="w-14 h-14 rounded-lg bg-gray-100 flex items-center justify-center flex-shrink-0">
                <Building2 size={18} className="text-gray-300" />
              </div>
            )}
            <div className="flex-1 min-w-0">
              <p className="text-sm font-semibold text-gray-900 truncate">{p.title}</p>
              {p.city && <div className="flex items-center gap-1 text-xs text-gray-400 mt-0.5"><MapPin size={10} />{p.city}</div>}
              <div className="flex items-center gap-2 mt-1">
                <span className="text-xs font-semibold text-gray-700">₹{Number(p.price).toLocaleString('en-IN')}</span>
                <StatusBadge status={p.status} />
                <span className="text-[10px] text-gray-300">
                  {new Date(getTimestamp(item)).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}
                </span>
              </div>
            </div>
          </div>
        )
      })}
    </div>
  )
}

function EF({ label, value, onChange, type = 'text', options, textarea }: {
  label: string; value: any; onChange: (v: string) => void; type?: string; options?: string[]; textarea?: boolean
}) {
  const cls = 'w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#3ECF8E]/30 focus:border-[#3ECF8E] transition-colors'
  return (
    <div>
      <label className="block text-xs font-semibold text-gray-500 mb-1">{label}</label>
      {options ? (
        <select value={value ?? ''} onChange={e => onChange(e.target.value)} className={cls}>
          {options.map(o => <option key={o} value={o}>{o.charAt(0).toUpperCase() + o.slice(1)}</option>)}
        </select>
      ) : textarea ? (
        <textarea rows={3} value={value ?? ''} onChange={e => onChange(e.target.value)} className={`${cls} resize-none`} />
      ) : (
        <input type={type} value={value ?? ''} onChange={e => onChange(e.target.value)} className={cls} />
      )}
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

function RoleBadge({ role }: { role: string }) {
  if (role === 'admin') return (
    <div className="flex items-center gap-1">
      <ShieldCheck size={11} className="text-red-500" />
      <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-red-50 text-red-700 border border-red-200">Admin</span>
    </div>
  )
  if (role === 'employee') return (
    <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-blue-50 text-blue-700 border border-blue-200">Employee</span>
  )
  return (
    <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-gray-100 text-gray-500 border border-gray-200">User</span>
  )
}

function TypeBadge({ type }: { type: string }) {
  const map: Record<string, string> = {
    apartment: 'bg-blue-50 text-blue-700', house: 'bg-purple-50 text-purple-700',
    villa: 'bg-orange-50 text-orange-700', land: 'bg-green-50 text-green-700',
    orr_plot: 'bg-indigo-50 text-indigo-700', commercial: 'bg-violet-50 text-violet-700',
  }
  return <span className={`px-2 py-1 rounded-full text-xs font-semibold ${map[type] ?? 'bg-gray-100 text-gray-600'}`}>{typeLabel(type)}</span>
}

function StatusBadge({ status }: { status: string }) {
  const map: Record<string, string> = {
    active: 'bg-green-50 text-green-700', pending: 'bg-yellow-50 text-yellow-700',
    sold: 'bg-gray-100 text-gray-600', leased: 'bg-purple-50 text-purple-700',
  }
  return <span className={`px-1.5 py-0.5 rounded-full text-[10px] font-semibold capitalize ${map[status] ?? 'bg-gray-100 text-gray-600'}`}>{status}</span>
}
