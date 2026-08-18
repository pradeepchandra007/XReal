import React, { useEffect, useRef, useState, KeyboardEvent, useCallback } from 'react'
import { TILE_URL, TILE_OPTIONS } from '../lib/tiles'
import { externalSearch } from '../lib/geocoder'
import { useSearchParams } from 'react-router-dom'
import { supabase, supabaseAdmin } from '../lib/supabase'
import { resizeImage } from '../lib/imageResize'
import { frameStyle, framingFor, isDefault } from '../lib/imagePosition'
import type { Framing } from '../lib/imagePosition'
import ImageFramer from '../components/ImageFramer'
import { useAuth } from '../context/AuthContext'
import { Plus, Pencil, Trash2, Search, X, Upload, ImagePlus, ChevronDown, ChevronUp, Check, MapPin, Building2, DollarSign, Calendar, Car, Tag, Star, ZoomIn, ChevronLeft, ChevronRight, Navigation, MessageSquare, Phone, Eye, Bookmark, Move, Users as UsersIcon } from 'lucide-react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { typeLabel } from '../lib/propertyTypes'

// Fix Leaflet marker icons broken by Vite
delete (L.Icon.Default.prototype as any)._getIconUrl
L.Icon.Default.mergeOptions({
  iconRetinaUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/images/marker-icon-2x.png',
  iconUrl:       'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/images/marker-icon.png',
  shadowUrl:     'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/images/marker-shadow.png',
})

const BHK_OPTIONS = ['Studio', '1 BHK', '2 BHK', '3 BHK', '4 BHK', '4+ BHK']
const CONDITION_OPTIONS = [{ value: 'new', label: 'New Property' }, { value: 'resale', label: 'Resale' }]
const PRESET_AMENITIES = [
  'Swimming Pool', 'Gym / Fitness Center', 'Parking', 'Security / CCTV',
  'Lift / Elevator', 'Power Backup', 'Water Supply 24/7', 'Garden / Park',
  "Children's Play Area", 'Club House', 'Wi-Fi', 'Air Conditioning',
  'Intercom', 'Maintenance Staff', 'Visitor Parking',
]

/** Boost levels. Plain numbers in the column, so any value works via SQL. */
const PRIORITY_OPTIONS = [
  { value: '0',  label: 'Normal' },
  { value: '5',  label: 'Boosted' },
  { value: '10', label: 'Top of results' },
  { value: '-5', label: 'Demoted' },
]

const EMPTY = {
  title: '', description: '', type: 'apartment', listing_type: 'sale',
  status: 'active', price: '', price_unit: 'total',
  size: '', address: '', city: '', state: '', zip: '',
  latitude: '', longitude: '', parking_spaces: '', year_built: '',
  zoning: '', contact_phone: '', owner_contact: '', bhk: '', property_condition: 'new',
  priority: '0',
  user_id: '',
}

export default function Properties() {
  const { role, session } = useAuth()
  const agentId = role === 'agent' ? session?.user?.id : null
  const [searchParams, setSearchParams] = useSearchParams()

  const [rows, setRows] = useState<any[]>([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const PAGE_SIZE = 20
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
  const [inquiryCounts, setInquiryCounts] = useState<Record<string, number>>({})
  const [pendingInquiryCounts, setPendingInquiryCounts] = useState<Record<string, number>>({})
  const [detailInquiries, setDetailInquiries] = useState<any[]>([])
  const [detailInquiriesLoading, setDetailInquiriesLoading] = useState(false)
  const [detailSavers, setDetailSavers] = useState<any[]>([])
  const [detailSaversLoading, setDetailSaversLoading] = useState(false)
  const [savingCover, setSavingCover] = useState(false)
  // Which photo the big frame is showing. Separate from "which is the cover"
  // so every photo can be previewed and reframed, not just the first.
  const [previewIndex, setPreviewIndex] = useState(0)
  const [savingPosition, setSavingPosition] = useState(false)
  const [sort, setSort] = useState<{ key: 'created_at' | 'view_count' | 'unique_viewer_count' | 'save_count'; dir: 'asc' | 'desc' }>({ key: 'created_at', dir: 'desc' })
  const [savedOnly, setSavedOnly] = useState(false)
  const [agentFilter, setAgentFilter] = useState('')   // '' = all agents
  const [agentOptions, setAgentOptions] = useState<any[]>([])
  const [posterNames, setPosterNames] = useState<Record<string, string>>({})
  const [posterPhones, setPosterPhones] = useState<Record<string, string>>({})

  function agentPhone(userId?: string | null) {
    if (!userId) return null
    return posterPhones[userId] ?? agentOptions.find(a => a.id === userId)?.phone ?? null
  }

  // Listings can be posted by agents or ordinary users, so resolve the name from
  // whoever actually owns the row rather than only matching the agent list.
  function agentName(userId?: string | null) {
    if (!userId) return 'Unassigned'
    const fromAgents = agentOptions.find(a => a.id === userId)
    return posterNames[userId] ?? (fromAgents ? (fromAgents.name || fromAgents.email) : '—')
  }

  function creatorName(userId?: string | null) {
    if (!userId) return '—'
    const fromAgents = agentOptions.find(a => a.id === userId)
    return posterNames[userId] ?? (fromAgents ? (fromAgents.name || fromAgents.email) : '—')
  }

  function toggleSort(key: 'view_count' | 'unique_viewer_count' | 'save_count') {
    setPage(1)
    setSort(s => s.key === key ? { key, dir: s.dir === 'desc' ? 'asc' : 'desc' } : { key, dir: 'desc' })
  }

  async function load(q = '', p = page) {
    setLoading(true)
    const from = (p - 1) * PAGE_SIZE
    const to   = from + PAGE_SIZE - 1
    let query = supabase.from('properties').select('*', { count: 'exact' }).order(sort.key, { ascending: sort.dir === 'asc' }).range(from, to)
    if (agentId) query = query.eq('user_id', agentId)
    else if (agentFilter) query = query.eq('user_id', agentFilter)
    if (savedOnly) query = query.gt('save_count', 0)
    if (q) {
      query = query.or(
        `title.ilike.%${q}%,city.ilike.%${q}%,contact_phone.ilike.%${q}%,address.ilike.%${q}%`
      )
    }
    const { data, count } = await query
    setRows(data ?? [])
    setTotal(count ?? 0)
    setLoading(false)

    // Resolve names for both the assigned agent and the original creator
    const posterIds = [...new Set(
      (data ?? []).flatMap((r: any) => [r.user_id, r.created_by]).filter(Boolean)
    )]
    if (posterIds.length) {
      const { data: profiles } = await supabaseAdmin.from('profiles').select('id, name, email, phone').in('id', posterIds)
      const resolved: Record<string, string> = {}
      for (const p of profiles ?? []) resolved[p.id] = p.name || p.email || '—'

      // Admin accounts created straight in Supabase Auth have no profiles row,
      // so fall back to their auth record (service role can read it).
      const missing = posterIds.filter(id => !resolved[id])
      if (missing.length) {
        const authUsers = await Promise.all(
          missing.map(id => supabaseAdmin.auth.admin.getUserById(id as string).catch(() => null))
        )
        authUsers.forEach((res, i) => {
          const u = res?.data?.user
          if (u) resolved[missing[i] as string] = u.user_metadata?.name || u.email || '—'
        })
      }

      setPosterNames(prev => ({ ...prev, ...resolved }))
      setPosterPhones(prev => {
        const next = { ...prev }
        for (const p of profiles ?? []) if (p.phone) next[p.id] = p.phone
        return next
      })
    }

    // Fetch inquiry counts for the properties on this page (service role — bypasses RLS)
    const ids = (data ?? []).map((r: any) => r.id)
    if (ids.length) {
      const { data: inqRows, error: inqErr } = await supabaseAdmin.from('inquiries').select('property_id, status').in('property_id', ids)
      if (inqErr) console.error('Inquiry counts load error:', inqErr)
      const counts: Record<string, number> = {}
      const pending: Record<string, number> = {}
      for (const r of inqRows ?? []) {
        counts[r.property_id] = (counts[r.property_id] ?? 0) + 1
        if (r.status === 'pending') pending[r.property_id] = (pending[r.property_id] ?? 0) + 1
      }
      setInquiryCounts(counts)
      setPendingInquiryCounts(pending)
    } else {
      setInquiryCounts({})
      setPendingInquiryCounts({})
    }
  }

  // Who saved/bookmarked this listing. saved_properties is RLS-restricted to
  // each row's owner, so this needs the service-role client. Profile names are
  // fetched separately rather than via an embed, since PostgREST can't be
  // relied on to expose that relationship.
  async function loadDetailSavers(propertyId: string) {
    setDetailSaversLoading(true)
    setDetailSavers([])
    const { data, error } = await supabaseAdmin
      .from('saved_properties')
      .select('user_id, saved_at')
      .eq('property_id', propertyId)
      .order('saved_at', { ascending: false })
    if (error) { console.error('Detail savers load error:', error); setDetailSaversLoading(false); return }

    const rows = data ?? []
    const ids = [...new Set(rows.map((r: any) => r.user_id).filter(Boolean))]
    let profileById = new Map<string, any>()
    if (ids.length) {
      const { data: profiles } = await supabaseAdmin.from('profiles').select('id, name, email, avatar').in('id', ids)
      profileById = new Map((profiles ?? []).map((p: any) => [p.id, p]))
    }
    setDetailSavers(rows.map((r: any) => ({ ...r, profile: profileById.get(r.user_id) ?? null })))
    setDetailSaversLoading(false)
  }

  // The cover photo is just images[0], so "set as cover" reorders the array.
  // Updates optimistically and reverts if the write fails.
  async function setCoverImage(index: number) {
    if (!detail || index === 0) return
    const prev = detail.images as string[]
    const imgs = [...prev]
    const [picked] = imgs.splice(index, 1)
    imgs.unshift(picked)

    setDetail({ ...detail, images: imgs })
    setSavingCover(true)
    const { error } = await supabase.from('properties').update({ images: imgs }).eq('id', detail.id)
    setSavingCover(false)

    if (error) {
      setDetail({ ...detail, images: prev })
      alert(`Failed to set cover photo: ${error.message}`)
      return
    }
    // The promoted photo is now first, so keep the frame pointed at it
    setPreviewIndex(0)
    // Keep the list row's thumbnail in sync without a full reload
    setRows(rs => rs.map(r => r.id === detail.id ? { ...r, images: imgs } : r))
  }

  // Opening a different property should start from its cover, not wherever
  // the previous one was left. Keyed on id so re-renders of the same detail
  // (e.g. after saving a framing) don't reset the frame under the user.
  useEffect(() => { setPreviewIndex(0) }, [detail?.id])

  /** Persist the framing for one image. Keyed by URL — see the migration. */
  async function saveImagePosition(url: string, value: Framing) {
    if (!detail) return
    const prev = (detail.image_positions ?? {}) as Record<string, string>
    const next = { ...prev, [url]: value }

    setDetail({ ...detail, image_positions: next })
    setSavingPosition(true)
    const { error } = await supabase
      .from('properties').update({ image_positions: next }).eq('id', detail.id)
    setSavingPosition(false)

    if (error) {
      setDetail({ ...detail, image_positions: prev })
      alert(`Failed to save framing: ${error.message}`)
      return
    }
    setRows(rs => rs.map(r => r.id === detail.id ? { ...r, image_positions: next } : r))
  }

  async function loadDetailInquiries(propertyId: string) {
    setDetailInquiriesLoading(true)
    setDetailInquiries([])
    const { data, error } = await supabaseAdmin
      .from('inquiries')
      .select('*')
      .eq('property_id', propertyId)
      .order('created_at', { ascending: false })
    if (error) console.error('Detail inquiries load error:', error)
    setDetailInquiries(data ?? [])
    setDetailInquiriesLoading(false)
  }

  // Deep-link support: open a specific property's detail panel via ?propertyId=... (e.g. from Inquiries page)
  useEffect(() => {
    const propertyId = searchParams.get('propertyId')
    if (!propertyId) return
    supabase.from('properties').select('*').eq('id', propertyId).single().then(({ data, error }) => {
      if (error) { console.error('Deep-link property load error:', error); return }
      if (data) { setDetail(data); loadDetailInquiries(data.id); loadDetailSavers(data.id) }
    })
    // Clear the param so it doesn't re-trigger / persist in the URL
    setSearchParams(prev => { prev.delete('propertyId'); return prev }, { replace: true })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const fetchSuggestions = useCallback(async (q: string) => {
    if (!q.trim()) { setSuggestions([]); return }
    let query = supabase
      .from('properties')
      .select('id, title, city, contact_phone, images, type')
      .or(`title.ilike.%${q}%,city.ilike.%${q}%,contact_phone.ilike.%${q}%`)
      .limit(6)
    if (agentId) query = query.eq('user_id', agentId)
    const { data } = await query
    setSuggestions(data ?? [])
  }, [agentId])

  useEffect(() => { load(search, page) }, [page, sort, savedOnly, agentFilter])

  // Agents are profiles with role 'agent'; properties link to them via user_id.
  // Only admins/employees see the picker — an agent's own view is already scoped.
  useEffect(() => {
    if (agentId) return
    supabase.from('profiles').select('id, name, email, phone').eq('role', 'agent').order('name')
      .then(({ data, error }) => {
        if (error) { console.error('Agent options load error:', error); return }
        setAgentOptions(data ?? [])
      })
  }, [agentId])
  // eslint-disable-next-line react-hooks/exhaustive-deps

  const [savedLocations, setSavedLocations] = useState<Array<{ label: string; lat: number; lng: number }>>([])
  useEffect(() => {
    supabase.from('properties')
      .select('address, city, latitude, longitude')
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
  }, [])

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
    setPage(1)
    load(q, 1)
  }

  function clearSearch() {
    setSearch('')
    setSuggestions([])
    setShowSuggestions(false)
    setPage(1)
    load('', 1)
  }

  function openAdd() { setForm({ ...EMPTY }); setModal('add') }
  function openEdit(row: any) {
    // Normalise null → '' so the agent <select> is controlled
    setForm({ ...row, user_id: row.user_id ?? '', priority: String(row.priority ?? 0) })
    setModal('edit')
  }

  async function handleImageUpload(files: FileList | null) {
    if (!files || files.length === 0) return
    setUploading(true)
    const uploaded: string[] = []
    for (const original of Array.from(files)) {
      // Downscale + re-encode before upload — see lib/imageResize.ts
      const file = (await resizeImage(original)).file
      const ext = file.name.split('.').pop()
      const path = `properties/${Date.now()}-${Math.random().toString(36).slice(2)}.${ext}`
      const { error } = await supabase.storage.from('property-images').upload(path, file, { upsert: false, contentType: file.type })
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
    if (!form.title?.trim()) { alert('Title is required'); return }
    if (!form.property_condition) { alert('Please select New Property or Resale'); return }
    // Agents implicitly own their own listings; admins must pick one, since the
    // public Call button has no number to dial without an assigned agent.
    if (!agentId && !form.user_id) { alert('Please assign an agent'); return }
    if (!Number(form.latitude) || !Number(form.longitude)) { alert('Location is required. Please select on map.'); return }
    setSaving(true)
    const payload = {
      ...form,
      price: Number(form.price),
      size: Number(form.size),
      latitude: Number(form.latitude) || null,
      longitude: Number(form.longitude) || null,
      parking_spaces: form.parking_spaces ? Number(form.parking_spaces) : null,
      year_built: form.year_built ? Number(form.year_built) : null,
      images: form.images ?? [],
      features: form.features ?? [],
      contact_phone: form.contact_phone || null,
      owner_contact: form.owner_contact || null,
      bhk: !['land', 'commercial', 'orr_plot'].includes(form.type) ? (form.bhk || null) : null,
      property_condition: form.property_condition || 'new',
      // Boost. Blank means 0 rather than null — the column is NOT NULL.
      priority: Number(form.priority) || 0,
      // Unassigned is stored as null, not an empty string (uuid column)
      user_id: form.user_id || null,
    }

    const { error } = modal === 'add'
      // A logged-in agent's own listings always stay assigned to them
      ? await supabase.from('properties').insert({ ...payload, ...(agentId ? { user_id: agentId, status: 'active' } : {}) })
      : await supabase.from('properties').update(agentId ? { ...payload, user_id: agentId } : payload).eq('id', form.id)

    setSaving(false)

    if (error) {
      console.error('Save error:', error)
      const friendly = /latitude|longitude/i.test(error.message)
        ? 'Location is required. Please select on map.'
        : `Failed to save: ${error.message}`
      alert(friendly)
      return
    }

    setModal(null)
    load(search, page)
  }

  async function del(id: string) {
    if (!confirm('Delete this property?')) return
    await supabase.from('properties').delete().eq('id', id)
    load(search, page)
  }

  return (
    <div className="p-6 max-w-6xl">
      <div className="flex items-center justify-between mb-6">
        <div>
          <h2 className="text-base font-semibold text-gray-900">Properties</h2>
          <p className="text-sm text-gray-500 mt-0.5">{total} {savedOnly ? 'saved listings' : 'total listings'}</p>
        </div>
        <div className="flex items-center gap-2">
          {!agentId && agentOptions.length > 0 && (
            <select
              value={agentFilter}
              onChange={e => { setPage(1); setAgentFilter(e.target.value) }}
              className={`px-2.5 py-1.5 rounded-md text-xs font-medium border transition-colors focus:outline-none focus:ring-2 focus:ring-[#3ECF8E]/20 ${
                agentFilter
                  ? 'bg-[#3ECF8E]/10 border-[#3ECF8E] text-[#2db97d]'
                  : 'bg-white border-gray-200 text-gray-500 hover:bg-gray-50'
              }`}
            >
              <option value="">All agents</option>
              {agentOptions.map(a => (
                <option key={a.id} value={a.id}>{a.name || a.email}</option>
              ))}
            </select>
          )}
          <button
            onClick={() => { setPage(1); setSavedOnly(v => !v) }}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium border transition-colors ${
              savedOnly
                ? 'bg-[#3ECF8E]/10 border-[#3ECF8E] text-[#2db97d]'
                : 'bg-white border-gray-200 text-gray-500 hover:bg-gray-50'
            }`}
          >
            <Bookmark size={13} /> Saved only
          </button>
          <button onClick={openAdd} className="flex items-center gap-2 bg-[#3ECF8E] text-white px-3 py-1.5 rounded-md text-xs font-medium hover:bg-[#2db97d] transition-colors">
            <Plus size={14} /> Add Property
          </button>
        </div>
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
              <th className="text-left px-4 py-2.5 text-xs font-medium text-gray-500">Status</th>
              <th className="text-left px-4 py-2.5 text-xs font-medium text-gray-500">Agent</th>
              <th className="text-left px-4 py-2.5 text-xs font-medium text-gray-500">Created by</th>
              <th className="text-left px-4 py-2.5 text-xs font-medium text-gray-500">
                <button onClick={() => toggleSort('view_count')} className="flex items-center gap-1 hover:text-gray-700 transition-colors">
                  Views {sort.key === 'view_count' && (sort.dir === 'desc' ? <ChevronDown size={12} /> : <ChevronUp size={12} />)}
                </button>
              </th>
              <th className="text-left px-4 py-2.5 text-xs font-medium text-gray-500">
                <button onClick={() => toggleSort('unique_viewer_count')} className="flex items-center gap-1 hover:text-gray-700 transition-colors">
                  Viewers {sort.key === 'unique_viewer_count' && (sort.dir === 'desc' ? <ChevronDown size={12} /> : <ChevronUp size={12} />)}
                </button>
              </th>
              <th className="text-left px-4 py-2.5 text-xs font-medium text-gray-500">
                <button onClick={() => toggleSort('save_count')} className="flex items-center gap-1 hover:text-gray-700 transition-colors">
                  Saves {sort.key === 'save_count' && (sort.dir === 'desc' ? <ChevronDown size={12} /> : <ChevronUp size={12} />)}
                </button>
              </th>
              <th className="text-left px-4 py-2.5 text-xs font-medium text-gray-500"></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-50">
            {loading ? (
              <tr><td colSpan={9} className="px-4 py-8 text-center text-xs text-gray-400">Loading…</td></tr>
            ) : rows.length === 0 ? (
              <tr><td colSpan={9} className="px-4 py-8 text-center text-xs text-gray-400">No properties found</td></tr>
            ) : rows.map(p => (
              <tr key={p.id} onClick={() => { setDetail(p); loadDetailInquiries(p.id); loadDetailSavers(p.id) }}
                className={`transition-colors cursor-pointer ${pendingInquiryCounts[p.id] ? 'bg-amber-50/60 hover:bg-amber-50' : 'hover:bg-gray-50/50'}`}>
                <td className="px-4 py-3">
                  <div className="flex items-center gap-2.5">
                    <div className="relative w-8 h-8 rounded-md overflow-hidden bg-gray-100 flex-shrink-0">
                      {(p.images ?? [])[0]
                        ? <img src={p.images[0]} alt="" className="w-full h-full object-cover" />
                        : <div className="w-full h-full flex items-center justify-center"><Building2 size={12} className="text-gray-300" /></div>}
                      {!!pendingInquiryCounts[p.id] && (
                        <span className="absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full bg-amber-500 border-2 border-white" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <p className="text-sm text-gray-800 font-medium truncate max-w-[160px]">{p.title}</p>
                        {!!pendingInquiryCounts[p.id] ? (
                          <span className="flex items-center gap-0.5 flex-shrink-0 text-[10px] font-semibold text-amber-700 bg-amber-100 border border-amber-200 rounded-full px-1.5 py-0.5">
                            <MessageSquare size={9} /> {pendingInquiryCounts[p.id]} pending
                          </span>
                        ) : !!inquiryCounts[p.id] && (
                          <span className="flex items-center gap-0.5 flex-shrink-0 text-[10px] font-semibold text-[#3ECF8E] bg-[#3ECF8E]/10 rounded-full px-1.5 py-0.5">
                            <MessageSquare size={9} /> {inquiryCounts[p.id]}
                          </span>
                        )}
                      </div>
                      {p.featured && <span className="text-[10px] text-amber-500 font-semibold">★ Featured</span>}
                      {!!p.priority && p.priority !== 0 && (
                        <span className={`text-[10px] font-semibold ${p.priority > 0 ? 'text-blue-500' : 'text-gray-400'}`}>
                          {p.priority > 0 ? `▲ Boost ${p.priority}` : `▼ ${p.priority}`}
                        </span>
                      )}
                    </div>
                  </div>
                </td>
                <td className="px-4 py-3"><TypeBadge type={p.type} /></td>
                <td className="px-4 py-3"><StatusBadge status={p.status} /></td>
                <td className="px-4 py-3 text-xs text-gray-500 whitespace-nowrap">{agentName(p.user_id)}</td>
                <td className="px-4 py-3 text-xs text-gray-500 whitespace-nowrap">{creatorName(p.created_by)}</td>
                <td className="px-4 py-3 text-xs text-gray-700 font-medium">{p.view_count ?? 0}</td>
                <td className="px-4 py-3 text-xs text-gray-700 font-medium">{p.unique_viewer_count ?? 0}</td>
                <td className="px-4 py-3 text-xs text-gray-700 font-medium">{p.save_count ?? 0}</td>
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

      {/* Pagination */}
      {total > PAGE_SIZE && (
        <div className="flex items-center justify-between px-6 py-3 border-t border-gray-200 bg-white">
          <p className="text-xs text-gray-500">
            Showing {(page - 1) * PAGE_SIZE + 1}–{Math.min(page * PAGE_SIZE, total)} of {total}
          </p>
          <div className="flex items-center gap-1">
            <button
              onClick={() => setPage(p => Math.max(1, p - 1))}
              disabled={page === 1}
              className="flex items-center gap-1 px-2.5 py-1.5 text-xs rounded border border-gray-200 text-gray-500 hover:bg-gray-50 disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
            >
              <ChevronLeft size={13} /> Prev
            </button>
            {Array.from({ length: Math.ceil(total / PAGE_SIZE) }, (_, i) => i + 1).map(p => {
              const totalPages = Math.ceil(total / PAGE_SIZE)
              const show = p === 1 || p === totalPages || Math.abs(p - page) <= 1
              if (!show && (p === 2 || p === totalPages - 1)) {
                return <span key={p} className="px-1 text-gray-400 text-xs">…</span>
              }
              if (!show) return null
              return (
                <button
                  key={p}
                  onClick={() => setPage(p)}
                  className={`w-7 h-7 rounded text-xs font-medium transition-colors ${
                    p === page
                      ? 'bg-[#3ECF8E] text-white'
                      : 'border border-gray-200 text-gray-500 hover:bg-gray-50'
                  }`}
                >
                  {p}
                </button>
              )
            })}
            <button
              onClick={() => setPage(p => Math.min(Math.ceil(total / PAGE_SIZE), p + 1))}
              disabled={page === Math.ceil(total / PAGE_SIZE)}
              className="flex items-center gap-1 px-2.5 py-1.5 text-xs rounded border border-gray-200 text-gray-500 hover:bg-gray-50 disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
            >
              Next <ChevronRight size={13} />
            </button>
          </div>
        </div>
      )}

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
                {!!pendingInquiryCounts[detail.id] && (
                  <span className="flex items-center gap-1 text-[10px] font-semibold text-amber-700 bg-amber-100 border border-amber-200 rounded-full px-2 py-0.5">
                    <MessageSquare size={10} /> {pendingInquiryCounts[detail.id]} pending
                  </span>
                )}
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
                  {/* Main image — drag to choose the focal point */}
                  <div className="relative">
                    <ImageFramer
                      url={detail.images[Math.min(previewIndex, detail.images.length - 1)]}
                      stored={(detail.image_positions ?? {})[detail.images[Math.min(previewIndex, detail.images.length - 1)]]}
                      saving={savingPosition}
                      onChange={v => saveImagePosition(detail.images[Math.min(previewIndex, detail.images.length - 1)], v)}
                    />
                    {/* Overlays sit outside the drag surface so they never
                        swallow a pointerdown meant for repositioning. */}
                    <div className="absolute bottom-14 left-2 flex items-center gap-2 pointer-events-none">
                      {previewIndex === 0 ? (
                        <span className="bg-[#3ECF8E] text-white text-[10px] font-semibold px-2 py-0.5 rounded-full">
                          {savingCover ? 'Saving…' : 'Cover'}
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setCoverImage(previewIndex)}
                          disabled={savingCover}
                          className="pointer-events-auto bg-white/90 hover:bg-white text-gray-800 text-[10px] font-semibold px-2 py-0.5 rounded-full shadow disabled:opacity-60"
                        >
                          {savingCover ? 'Saving…' : 'Make cover'}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setLightbox({ images: detail.images, index: previewIndex })}
                        className="pointer-events-auto flex items-center gap-1 bg-black/50 hover:bg-black/70 text-white text-[10px] font-medium px-2 py-0.5 rounded-full"
                      >
                        <ZoomIn size={10} /> View
                      </button>
                    </div>
                    {detail.images.length > 1 && (
                      <span className="absolute bottom-14 right-2 bg-black/50 text-white text-xs px-2 py-0.5 rounded-full pointer-events-none">
                        {Math.min(previewIndex, detail.images.length - 1) + 1} / {detail.images.length}
                      </span>
                    )}
                  </div>
                  {/* Thumbnail strip — click a photo to make it the cover */}
                  {detail.images.length > 1 && (
                    <div className="bg-gray-50 border-b border-gray-100 p-2.5">
                      <p className="text-[10px] text-gray-400 mb-1.5">
                        Click a photo to preview and reframe it.
                        {' '}
                        {/* The cover is what shows large on the site, so call
                            out when it's the one still using the default. */}
                        {isDefault(framingFor(detail.image_positions, detail.images[0]))
                          ? <span className="text-amber-600">The cover photo is still unframed.</span>
                          : null}
                      </p>
                      <div className="flex gap-2 overflow-x-auto">
                        {detail.images.map((url: string, i: number) => (
                          <button
                            key={`${url}-${i}`}
                            type="button"
                            onClick={() => setPreviewIndex(i)}
                            title={i === 0 ? 'Cover photo' : 'Preview and reframe'}
                            className={`relative w-20 h-20 flex-shrink-0 rounded-lg overflow-hidden transition-all cursor-pointer ${
                              i === previewIndex ? 'ring-2 ring-gray-800' : 'opacity-60 hover:opacity-100'
                            }`}
                          >
                            {/* Thumbnails honour the saved framing too, so what
                                you pick here is what you see everywhere. */}
                            <img
                              src={url}
                              alt=""
                              className="w-full h-full object-cover"
                              style={frameStyle(detail.image_positions, url)}
                            />
                            {i === 0 && (
                              <span className="absolute inset-x-0 bottom-0 bg-[#3ECF8E] text-white text-[9px] font-semibold text-center py-0.5">
                                Cover
                              </span>
                            )}
                            {/* Which photos you've actually framed isn't
                                otherwise visible, and framing the wrong one
                                looks identical to the feature not working. */}
                            {!isDefault(framingFor(detail.image_positions, url)) && (
                              <span
                                title="Custom framing"
                                className="absolute top-1 right-1 w-4 h-4 rounded-full bg-gray-900/70 text-white flex items-center justify-center"
                              >
                                <Move size={9} />
                              </span>
                            )}
                          </button>
                        ))}
                      </div>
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
                  {detail.bhk && <DetailRow icon={<Building2 size={13} />} label="BHK" value={detail.bhk} />}
                  {detail.property_condition && <DetailRow icon={<Tag size={13} />} label="Condition" value={detail.property_condition === 'new' ? 'New Property' : 'Resale'} />}
                  <DetailRow icon={<Phone size={13} />} label="Agent Contact" value={agentPhone(detail.user_id) ?? '—'} />
                  {detail.owner_contact && <DetailRow icon={<Phone size={13} />} label="Owner Contact" value={detail.owner_contact} />}
                  <DetailRow icon={<UsersIcon size={13} />} label="Agent" value={agentName(detail.user_id)} />
                  <DetailRow icon={<Pencil size={13} />} label="Created by" value={creatorName(detail.created_by)} />
                  {detail.parking_spaces && <DetailRow icon={<Car size={13} />} label="Parking" value={`${detail.parking_spaces} spaces`} />}
                  {detail.year_built && <DetailRow icon={<Calendar size={13} />} label="Year built" value={detail.year_built} />}
                  {detail.zoning && <DetailRow icon={<Building2 size={13} />} label="Zoning" value={detail.zoning} />}
                  {(detail.latitude && detail.longitude) && (
                    <DetailRow icon={<MapPin size={13} />} label="Coordinates" value={`${detail.latitude}, ${detail.longitude}`} />
                  )}
                </div>
              </div>

              {/* Location map */}
              {(detail.latitude && detail.longitude) && (
                <div className="px-6 py-5 border-b border-gray-100">
                  <div className="flex items-center justify-between mb-3">
                    <p className="text-[10px] font-semibold text-gray-400 uppercase tracking-wider">Location</p>
                    <a
                      href={`https://www.google.com/maps/search/?api=1&query=${detail.latitude},${detail.longitude}`}
                      target="_blank"
                      rel="noreferrer"
                      className="text-[10px] font-medium text-[#3ECF8E] hover:underline flex items-center gap-1"
                    >
                      Open in Maps <Navigation size={10} />
                    </a>
                  </div>
                  <AdminMapView lat={Number(detail.latitude)} lng={Number(detail.longitude)} />
                </div>
              )}

              {/* Engagement */}
              <div className="px-6 py-5 border-b border-gray-100">
                <p className="text-[10px] font-semibold text-gray-400 uppercase tracking-wider mb-3">Engagement</p>
                <div className="grid grid-cols-3 gap-3">
                  <div className="bg-gray-50 rounded-xl px-4 py-3">
                    <div className="flex items-center gap-1.5 text-gray-400 mb-1">
                      <Eye size={13} />
                      <span className="text-[10px] font-semibold uppercase">Views</span>
                    </div>
                    <p className="text-lg font-bold text-gray-900">{detail.view_count ?? 0}</p>
                  </div>
                  <div className="bg-gray-50 rounded-xl px-4 py-3">
                    <div className="flex items-center gap-1.5 text-gray-400 mb-1">
                      <UsersIcon size={13} />
                      <span className="text-[10px] font-semibold uppercase">Viewers</span>
                    </div>
                    <p className="text-lg font-bold text-gray-900">{detail.unique_viewer_count ?? 0}</p>
                  </div>
                  <div className="bg-gray-50 rounded-xl px-4 py-3">
                    <div className="flex items-center gap-1.5 text-gray-400 mb-1">
                      <Bookmark size={13} />
                      <span className="text-[10px] font-semibold uppercase">Saves</span>
                    </div>
                    <p className="text-lg font-bold text-gray-900">
                      {detailSaversLoading ? '…' : detailSavers.length}
                    </p>
                  </div>
                </div>

                {/* Who saved it */}
                <div className="mt-4">
                  <p className="text-[10px] font-semibold text-gray-400 uppercase tracking-wider mb-2">Saved by</p>
                  {detailSaversLoading ? (
                    <p className="text-xs text-gray-400">Loading…</p>
                  ) : detailSavers.length === 0 ? (
                    <p className="text-xs text-gray-400">No one has saved this listing yet.</p>
                  ) : (
                    <div className="space-y-1.5">
                      {detailSavers.map((s: any) => (
                        <div key={s.user_id} className="flex items-center gap-2.5 bg-gray-50 rounded-lg px-3 py-2">
                          {s.profile?.avatar ? (
                            <img src={s.profile.avatar} alt="" className="w-7 h-7 rounded-full object-cover flex-shrink-0" />
                          ) : (
                            <div className="w-7 h-7 rounded-full bg-[#3ECF8E]/10 flex items-center justify-center flex-shrink-0">
                              <span className="text-[10px] font-bold text-[#3ECF8E]">
                                {(s.profile?.name ?? '?').charAt(0).toUpperCase()}
                              </span>
                            </div>
                          )}
                          <div className="min-w-0 flex-1">
                            <p className="text-xs font-medium text-gray-800 truncate">{s.profile?.name ?? 'Unknown user'}</p>
                            {s.profile?.email && <p className="text-[10px] text-gray-400 truncate">{s.profile.email}</p>}
                          </div>
                          <span className="text-[10px] text-gray-400 flex-shrink-0">
                            {new Date(s.saved_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {/* Amenities */}
              {(detail.features ?? []).length > 0 && (
                <div className="px-6 py-5 border-b border-gray-100">
                  <p className="text-[10px] font-semibold text-gray-400 uppercase tracking-wider mb-3">Amenities</p>
                  <div className="grid grid-cols-2 gap-2">
                    {(detail.features as string[]).map((f: string, i: number) => (
                      <div key={i} className="flex items-center gap-2 bg-gray-50 rounded-lg px-3 py-2">
                        <span className="text-sm">{amenityIcon(f)}</span>
                        <span className="text-xs text-gray-600 capitalize">{f}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Inquiries */}
              <div className="px-6 py-5 border-b border-gray-100">
                <p className="text-[10px] font-semibold text-gray-400 uppercase tracking-wider mb-3">
                  Inquiries {detailInquiries.length > 0 && `(${detailInquiries.length})`}
                </p>
                {detailInquiriesLoading ? (
                  <p className="text-xs text-gray-400">Loading…</p>
                ) : detailInquiries.length === 0 ? (
                  <p className="text-xs text-gray-400">No inquiries yet for this listing.</p>
                ) : (
                  <div className="space-y-2">
                    {detailInquiries.map(inq => (
                      <div key={inq.id} className={`flex items-start gap-2.5 rounded-lg px-3 py-2.5 ${inq.status === 'pending' ? 'bg-amber-50 border border-amber-200' : 'bg-gray-50'}`}>
                        <div className={`w-6 h-6 rounded-md flex items-center justify-center flex-shrink-0 mt-0.5 ${inq.type === 'call' ? 'bg-green-50' : 'bg-[#3ECF8E]/10'}`}>
                          {inq.type === 'call'
                            ? <Phone size={12} className="text-green-600" />
                            : <MessageSquare size={12} className="text-[#3ECF8E]" />}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2 mb-0.5">
                            {inq.phone && (
                              <a href={`tel:${inq.phone}`} onClick={e => e.stopPropagation()} className="text-xs font-semibold text-gray-800 hover:text-[#3ECF8E]">
                                {inq.phone}
                              </a>
                            )}
                            <span className={`text-[9px] font-medium capitalize px-1.5 py-0.5 rounded ${
                              inq.status === 'answered' ? 'bg-green-50 text-green-700'
                              : inq.status === 'closed' ? 'bg-gray-100 text-gray-500'
                              : 'bg-amber-50 text-amber-700'
                            }`}>
                              {inq.status}
                            </span>
                          </div>
                          <p className="text-xs text-gray-600 truncate">{inq.message ?? '—'}</p>
                          <p className="text-[10px] text-gray-400 mt-0.5">
                            {new Date(inq.created_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })}
                          </p>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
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
                <Field label="Title *" value={form.title} onChange={v => setForm((f:any)=>({...f,title:v}))} />
                <Field label="Description" value={form.description} onChange={v => setForm((f:any)=>({...f,description:v}))} />
                <div className="grid grid-cols-2 gap-3">
                  <Field label="Property type" value={form.type} onChange={v => setForm((f:any)=>({...f,type:v}))} options={[{value:'apartment',label:'Apartment'},{value:'house',label:'Individual House'},{value:'villa',label:'Villa'},{value:'land',label:'Land'},{value:'orr_plot',label:'Plot around ORR'},{value:'commercial',label:'Commercial'}]} />
                  <Field label="Listing type" value={form.listing_type} onChange={v => setForm((f:any)=>({...f,listing_type:v}))} options={[{value:'sale',label:'For Sale'},{value:'lease',label:'For Lease'}]} />
                  {!agentId && <Field label="Status" value={form.status} onChange={v => setForm((f:any)=>({...f,status:v}))} options={['active','pending','sold','leased'].map(v=>({value:v,label:v.charAt(0).toUpperCase()+v.slice(1)}))} />}
                  {!agentId && (
                    <Field
                      label="Assigned agent *"
                      value={form.user_id ?? ''}
                      onChange={v => setForm((f:any)=>({...f,user_id:v}))}
                      options={[{ value: '', label: 'Select an agent…' }, ...agentOptions.map(a => ({ value: a.id, label: a.name || a.email }))]}
                    />
                  )}
                  <Field label="Owner contact" value={form.owner_contact} onChange={v => setForm((f:any)=>({...f,owner_contact:v}))} />
                  {/* Higher sorts first everywhere listings are shown. 0 is
                      normal; negatives push a listing down. */}
                  <Field
                    label="Boost priority"
                    value={form.priority ?? '0'}
                    onChange={v => setForm((f:any)=>({...f,priority:v}))}
                    options={PRIORITY_OPTIONS}
                  />
                  <Field label="New or Resale" value={form.property_condition} onChange={v => setForm((f:any)=>({...f,property_condition:v}))} options={CONDITION_OPTIONS} />
                  {!['land', 'commercial', 'orr_plot'].includes(form.type) && (
                    <Field label="BHK" value={form.bhk} onChange={v => setForm((f:any)=>({...f,bhk:v}))} options={[{value:'',label:'—'},...BHK_OPTIONS.map(b=>({value:b,label:b}))]} />
                  )}
                </div>
              </Section>

              {/* Pricing */}
              <Section title="Pricing & size" description="Set the price and property dimensions.">
                <div className="grid grid-cols-3 gap-3">
                  <div className="col-span-2"><Field label="Price (₹) *" value={form.price} onChange={v => setForm((f:any)=>({...f,price:v}))} type="number" /></div>
                  <Field label="Per" value={form.price_unit} onChange={v => setForm((f:any)=>({...f,price_unit:v}))} options={['total','sqft','month'].map(v=>({value:v,label:v}))} />
                </div>
                <Field label="Size (sq ft)" value={form.size} onChange={v => setForm((f:any)=>({...f,size:v}))} type="number" />
              </Section>

              {/* Location */}
              <Section title="Location" description="Property address and coordinates.">
                <Field label="Street address *" value={form.address} onChange={v => setForm((f:any)=>({...f,address:v}))} />
                <div className="grid grid-cols-3 gap-3">
                  <div className="col-span-2"><Field label="City *" value={form.city} onChange={v => setForm((f:any)=>({...f,city:v}))} /></div>
                  <Field label="State" value={form.state} onChange={v => setForm((f:any)=>({...f,state:v}))} />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <Field label="ZIP code" value={form.zip} onChange={v => setForm((f:any)=>({...f,zip:v}))} />
                  <div />
                </div>
                <AdminMapPicker
                  lat={Number(form.latitude) || 0}
                  lng={Number(form.longitude) || 0}
                  onChange={(la, ln) => setForm((f: any) => ({ ...f, latitude: la, longitude: ln }))}
                  onReverseGeocode={(city, state) => setForm((f: any) => ({
                    ...f,
                    ...(city && !f.city?.trim() ? { city } : {}),
                    ...(state && !f.state?.trim() ? { state } : {}),
                  }))}
                  savedLocations={savedLocations}
                />
              </Section>

              {/* Amenities */}
              <Section title="Amenities" description="Select from common amenities or add custom ones.">
                <div className="grid grid-cols-2 gap-2 mb-4">
                  {PRESET_AMENITIES.map(a => {
                    const selected = (form.features ?? []).includes(a)
                    return (
                      <button key={a} type="button"
                        onClick={() => setForm((f: any) => ({
                          ...f,
                          features: selected
                            ? (f.features ?? []).filter((x: string) => x !== a)
                            : [...(f.features ?? []), a],
                        }))}
                        className={`flex items-center gap-2 px-3 py-2 rounded-lg border text-xs font-medium text-left transition-colors ${
                          selected
                            ? 'bg-[#3ECF8E]/10 border-[#3ECF8E] text-[#2db97d]'
                            : 'bg-white border-gray-200 text-gray-500 hover:border-[#3ECF8E]/40 hover:text-gray-700'
                        }`}>
                        <span className={`w-3.5 h-3.5 rounded flex items-center justify-center shrink-0 ${selected ? 'bg-[#3ECF8E]' : 'border border-gray-300 bg-white'}`}>
                          {selected && <Check size={9} color="white" strokeWidth={3} />}
                        </span>
                        {a}
                      </button>
                    )
                  })}
                </div>
                <p className="text-[11px] text-gray-400 mb-2">Add a custom amenity</p>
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

              {/* Additional details */}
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

const AMENITY_ICONS: Record<string, string> = {
  pool: '🏊', gym: '🏋️', parking: '🅿️', garden: '🌿', security: '🔒',
  lift: '🛗', wifi: '📶', ac: '❄️', power: '⚡', water: '💧',
}
function amenityIcon(name: string) {
  const n = name.toLowerCase()
  return Object.entries(AMENITY_ICONS).find(([k]) => n.includes(k))?.[1] ?? '✓'
}

/**
 * Search a place by name and drop the map pin on it, so an admin doesn't have
 * to hunt for an area by dragging. Uses Photon (OSM-based, handles partial
 * words) biased to Hyderabad.
 */
function PlaceSearchBox({ onPick }: { onPick: (lat: number, lng: number) => void }) {
  const [q, setQ] = useState('')
  const [results, setResults] = useState<Array<{ label: string; lat: number; lng: number }>>([])
  const [searching, setSearching] = useState(false)
  const [open, setOpen] = useState(false)
  const debounce = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => {
    if (debounce.current) clearTimeout(debounce.current)
    if (q.trim().length < 3) { setResults([]); setOpen(false); return }

    debounce.current = setTimeout(async () => {
      setSearching(true)
      try {
        const items = (await externalSearch(q, { lat: 17.3850, lng: 78.4867 }, 6))
          .map(r => ({ label: r.name, lat: r.coords.lat, lng: r.coords.lng }))
          .filter(r => r.label && Number.isFinite(r.lat) && Number.isFinite(r.lng))
        setResults(items)
        setOpen(items.length > 0)
      } catch {
        setResults([])
      } finally {
        setSearching(false)
      }
    }, 300)
  }, [q])

  return (
    <div className="relative mb-2">
      <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-400" />
      <input
        value={q}
        onChange={e => setQ(e.target.value)}
        onFocus={() => results.length > 0 && setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        placeholder="Search a place to drop the pin…"
        className="w-full pl-8 pr-8 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-[#3ECF8E]/30 focus:border-[#3ECF8E]"
      />
      {q && (
        <button type="button" onClick={() => { setQ(''); setResults([]); setOpen(false) }}
          className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600">
          <X size={13} />
        </button>
      )}
      {open && (
        <div className="absolute top-full left-0 right-0 mt-1 bg-white border border-gray-200 rounded-lg shadow-lg z-[500] overflow-hidden max-h-56 overflow-y-auto">
          {results.map((r, i) => (
            <button
              key={i}
              type="button"
              onMouseDown={() => { onPick(r.lat, r.lng); setQ(r.label); setOpen(false) }}
              className="w-full flex items-start gap-2 px-3 py-2 text-left hover:bg-gray-50 transition-colors"
            >
              <MapPin size={12} className="text-[#3ECF8E] mt-0.5 shrink-0" />
              <span className="text-xs text-gray-700">{r.label}</span>
            </button>
          ))}
        </div>
      )}
      {searching && <p className="text-[10px] text-gray-400 mt-1">Searching…</p>}
    </div>
  )
}

// Read-only counterpart to AdminMapPicker — just shows where a listing is.
function AdminMapView({ lat, lng }: { lat: number; lng: number }) {
  const containerRef = useRef<HTMLDivElement>(null)
  const mapRef = useRef<L.Map | null>(null)

  useEffect(() => {
    if (!containerRef.current) return

    if (!mapRef.current) {
      const map = L.map(containerRef.current, {
        scrollWheelZoom: false,
        zoomControl: true,
        attributionControl: false,
      }).setView([lat, lng], 15)
      L.tileLayer(TILE_URL, TILE_OPTIONS).addTo(map)
      L.marker([lat, lng]).addTo(map)
      mapRef.current = map
      // The panel animates in, so the container has no size on first paint
      setTimeout(() => map.invalidateSize(), 100)
    } else {
      mapRef.current.setView([lat, lng], 15)
    }

    return () => { mapRef.current?.remove(); mapRef.current = null }
  }, [lat, lng])

  return <div ref={containerRef} className="h-52 w-full rounded-lg overflow-hidden border border-gray-200" />
}

function AdminMapPicker({ lat, lng, onChange, onReverseGeocode, savedLocations }: {
  lat: number; lng: number
  onChange: (lat: number, lng: number) => void
  onReverseGeocode?: (city: string, state: string) => void
  savedLocations?: Array<{ label: string; lat: number; lng: number }>
}) {
  const containerRef    = useRef<HTMLDivElement>(null)
  const mapRef          = useRef<L.Map | null>(null)
  const markerRef       = useRef<L.Marker | null>(null)
  const onChangeRef     = useRef(onChange)
  const onRGRef         = useRef(onReverseGeocode)
  onChangeRef.current   = onChange
  onRGRef.current       = onReverseGeocode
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
    const defaultLat = 17.3850, defaultLng = 78.4867
    const map = L.map(containerRef.current, { scrollWheelZoom: true }).setView([defaultLat, defaultLng], 12)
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
        () => {},
        { timeout: 6000 }
      )
    }
    return () => { map.remove(); mapRef.current = null }
  }, [reverseGeocode])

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
      pos => { setDetecting(false); onChangeRef.current(pos.coords.latitude, pos.coords.longitude); reverseGeocode(pos.coords.latitude, pos.coords.longitude) },
      () => setDetecting(false),
      { timeout: 8000 }
    )
  }

  return (
    <div>
      <div className="flex items-center justify-between mb-2">
        <label className="text-xs font-semibold text-gray-500 flex items-center gap-1.5">
          <MapPin size={11} /> Pin Location on Map
        </label>
        <button type="button" onClick={detectLocation} disabled={detecting}
          className="flex items-center gap-1 text-xs text-[#3ECF8E] font-semibold hover:text-[#2db97d] disabled:opacity-50 transition-colors">
          <Navigation size={11} />
          {detecting ? 'Detecting…' : 'Use my location'}
        </button>
      </div>
      <PlaceSearchBox onPick={(la, ln) => jumpTo(la, ln)} />

      {savedLocations && savedLocations.length > 0 && (
        <div className="mb-2">
          <p className="text-xs font-bold text-gray-800 mb-1.5">Select a previously used location</p>
          <div className="flex flex-wrap gap-1.5">
            {savedLocations.map((loc, i) => (
              <button key={i} type="button" onClick={() => jumpTo(loc.lat, loc.lng)}
                className="flex items-center gap-1 px-2.5 py-1 rounded-full bg-gray-50 border border-gray-200 text-xs text-gray-500 hover:border-[#3ECF8E] hover:text-[#3ECF8E] hover:bg-[#3ECF8E]/5 transition-colors truncate max-w-[180px]">
                <MapPin size={9} className="shrink-0" />
                <span className="truncate">{loc.label}</span>
              </button>
            ))}
          </div>
        </div>
      )}
      <div ref={containerRef} style={{ height: 200, zIndex: 0 }}
        className="w-full rounded-lg overflow-hidden border border-gray-200" />
      <p className="text-[11px] text-gray-400 mt-1.5">
        {lat && lng ? `📍 ${lat.toFixed(5)}, ${lng.toFixed(5)}` : 'Click the map or drag the pin to set location'}
      </p>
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
    apartment:  'bg-blue-50 text-blue-700 border border-blue-200',
    house:      'bg-purple-50 text-purple-700 border border-purple-200',
    villa:      'bg-orange-50 text-orange-700 border border-orange-200',
    land:       'bg-green-50 text-green-700 border border-green-200',
    orr_plot:   'bg-indigo-50 text-indigo-700 border border-indigo-200',
    commercial: 'bg-violet-50 text-violet-700 border border-violet-200',
  }
  return <span className={`inline-flex px-1.5 py-0.5 rounded text-[10px] font-medium ${map[type] ?? 'bg-gray-100 text-gray-600 border border-gray-200'}`}>{typeLabel(type)}</span>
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
