import React, { useEffect, useRef, useState } from 'react'
import { supabase, supabaseAdmin } from '../lib/supabase'
import { Building2, UserCheck, Users, MessageSquare, MapPin, ExternalLink, X, Star, Car, Calendar, Tag, ChevronDown, Check, Eye, Bookmark, UserCircle, TrendingUp } from 'lucide-react'
import { typeLabel } from '../lib/propertyTypes'

const STATUS_OPTIONS = ['active', 'pending', 'sold', 'leased']
const STATUS_STYLE: Record<string, { badge: string; dot: string }> = {
  active:  { badge: 'bg-green-50 text-green-700 border-green-200',  dot: 'bg-green-500' },
  pending: { badge: 'bg-amber-50 text-amber-700 border-amber-200',  dot: 'bg-amber-400' },
  sold:    { badge: 'bg-gray-100 text-gray-500 border-gray-200',    dot: 'bg-gray-400' },
  leased:  { badge: 'bg-purple-50 text-purple-700 border-purple-200', dot: 'bg-purple-400' },
}

function PropertyStatusPicker({ status, onChange }: { status: string; onChange: (s: string) => void }) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const s = STATUS_STYLE[status] ?? STATUS_STYLE.pending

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
        onClick={() => setOpen(o => !o)}
        className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-full border text-xs font-semibold capitalize ${s.badge}`}
      >
        <span className={`w-1.5 h-1.5 rounded-full ${s.dot}`} />
        {status}
        <ChevronDown size={11} className={`transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && (
        <div className="absolute left-0 top-9 z-[200] bg-white border border-gray-200 rounded-xl shadow-lg overflow-hidden w-36">
          {STATUS_OPTIONS.map(opt => {
            const st = STATUS_STYLE[opt]
            return (
              <button
                key={opt}
                onClick={() => { onChange(opt); setOpen(false) }}
                className="w-full flex items-center justify-between px-3 py-2.5 text-xs font-medium capitalize hover:bg-gray-50 text-gray-700"
              >
                <div className="flex items-center gap-2">
                  <span className={`w-2 h-2 rounded-full ${st.dot}`} />
                  {opt}
                </div>
                {opt === status && <Check size={12} className="text-[#3ECF8E]" />}
              </button>
            )
          })}
        </div>
      )}
    </div>
  )
}

interface Stats {
  properties: number; agents: number; users: number; inquiries: number
  activeListings: number; pendingInquiries: number
  totalViews: number; uniqueViewers: number; totalSaves: number
  savedListings: number; viewedListings: number
}

export default function Dashboard() {
  const [stats, setStats] = useState<Stats>({
    properties: 0, agents: 0, users: 0, inquiries: 0, activeListings: 0, pendingInquiries: 0,
    totalViews: 0, uniqueViewers: 0, totalSaves: 0, savedListings: 0, viewedListings: 0,
  })
  const [recentProperties, setRecentProperties] = useState<any[]>([])
  const [recentInquiries, setRecentInquiries] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [detail, setDetail] = useState<any>(null)
  const [updatingStatus, setUpdatingStatus] = useState(false)

  async function updatePropertyStatus(id: string, status: string) {
    setUpdatingStatus(true)
    await supabase.from('properties').update({ status }).eq('id', id)
    setDetail((d: any) => d ? { ...d, status } : d)
    setRecentProperties(rows => rows.map(r => r.id === id ? { ...r, status } : r))
    setUpdatingStatus(false)
  }

  useEffect(() => {
    async function load() {
      // Counts
      const [
        { count: propCount }, { count: agentCount }, { count: userCount }, { count: inqCount },
        { count: activeCount }, { count: pendingCount },
        { data: engagementRows }, { data: viewerRows }, { count: saveCount },
      ] = await Promise.all([
        supabase.from('properties').select('*', { count: 'exact', head: true }),
        supabase.from('agents').select('*', { count: 'exact', head: true }),
        supabase.from('profiles').select('*', { count: 'exact', head: true }),
        supabaseAdmin.from('inquiries').select('*', { count: 'exact', head: true }),
        supabase.from('properties').select('*', { count: 'exact', head: true }).eq('status', 'active'),
        supabaseAdmin.from('inquiries').select('*', { count: 'exact', head: true }).eq('status', 'pending'),
        // Per-listing counters, summed for platform totals
        supabase.from('properties').select('view_count, save_count'),
        // Distinct people who've viewed anything — the per-listing unique counts
        // can't just be summed, since one person viewing 3 listings counts 3 times
        supabaseAdmin.from('property_views').select('user_id'),
        supabaseAdmin.from('saved_properties').select('*', { count: 'exact', head: true }),
      ])

      const engagement = engagementRows ?? []
      setStats({
        properties: propCount ?? 0, agents: agentCount ?? 0,
        users: userCount ?? 0, inquiries: inqCount ?? 0,
        activeListings: activeCount ?? 0, pendingInquiries: pendingCount ?? 0,
        totalViews: engagement.reduce((s, r: any) => s + (r.view_count ?? 0), 0),
        viewedListings: engagement.filter((r: any) => (r.view_count ?? 0) > 0).length,
        savedListings: engagement.filter((r: any) => (r.save_count ?? 0) > 0).length,
        uniqueViewers: new Set((viewerRows ?? []).map((r: any) => r.user_id).filter(Boolean)).size,
        totalSaves: saveCount ?? 0,
      })

      // Recent properties
      const { data: recent, error: propErr } = await supabase
        .from('properties').select('*,agent:agents(name)')
        .order('created_at', { ascending: false }).limit(6)
      if (propErr) console.error('properties error:', propErr)
      setRecentProperties(recent ?? [])

      // Recent inquiries (no join)
      const { data: inqList, error: inqErr } = await supabaseAdmin
        .from('inquiries').select('id,property_id,phone,message,status,created_at')
        .order('created_at', { ascending: false }).limit(5)
      if (inqErr) console.error('inquiries error:', inqErr)

      // Enrich with property titles
      const list = inqList ?? []
      const propIds = [...new Set(list.map((i: any) => i.property_id).filter(Boolean))]
      let propMap: Record<string, string> = {}
      if (propIds.length > 0) {
        const { data: titles } = await supabase.from('properties').select('id,title').in('id', propIds)
        titles?.forEach((p: any) => { propMap[p.id] = p.title })
      }
      setRecentInquiries(list.map((i: any) => ({ ...i, propertyTitle: propMap[i.property_id] ?? null })))
      setLoading(false)
    }
    load()
  }, [])

  const STATS = [
    { label: 'Total Properties', value: stats.properties, sub: `${stats.activeListings} active`, icon: Building2 },
    { label: 'Inquiries', value: stats.inquiries, sub: `${stats.pendingInquiries} pending`, icon: MessageSquare },
    { label: 'Users', value: stats.users, sub: 'registered', icon: Users },
    { label: 'Agents', value: stats.agents, sub: 'on platform', icon: UserCheck },
  ]

  const ENGAGEMENT_STATS = [
    { label: 'Total Views', value: stats.totalViews, sub: `across ${stats.viewedListings} listing${stats.viewedListings === 1 ? '' : 's'}`, icon: Eye },
    { label: 'Unique Viewers', value: stats.uniqueViewers, sub: 'distinct signed-in users', icon: UserCircle },
    { label: 'Saves', value: stats.totalSaves, sub: `on ${stats.savedListings} listing${stats.savedListings === 1 ? '' : 's'}`, icon: Bookmark },
    {
      label: 'Avg Views / Listing',
      value: stats.viewedListings ? Math.round((stats.totalViews / stats.viewedListings) * 10) / 10 : 0,
      sub: 'among viewed listings',
      icon: TrendingUp,
    },
  ]

  return (
    <div className="p-6 max-w-6xl">

      {/* Page heading */}
      <div className="mb-6">
        <h2 className="text-base font-semibold text-gray-900">Platform Overview</h2>
        <p className="text-sm text-gray-500 mt-0.5">Monitor your Sonthillu commercial property platform</p>
      </div>

      {/* Stat cards */}
      <div className="grid grid-cols-4 gap-4 mb-4">
        {STATS.map(({ label, value, sub, icon: Icon }) => (
          <div key={label} className="border border-gray-200 rounded-lg p-4 bg-white hover:border-gray-300 transition-colors">
            <div className="flex items-center justify-between mb-3">
              <p className="text-xs text-gray-500 font-medium">{label}</p>
              <Icon size={14} className="text-gray-400" />
            </div>
            <p className="text-2xl font-semibold text-gray-900 mb-0.5">{loading ? '—' : value}</p>
            <p className="text-xs text-gray-400">{sub}</p>
          </div>
        ))}
      </div>

      {/* Engagement stats */}
      <div className="grid grid-cols-4 gap-4 mb-8">
        {ENGAGEMENT_STATS.map(({ label, value, sub, icon: Icon }) => (
          <div key={label} className="border border-gray-200 rounded-lg p-4 bg-gray-50/60 hover:border-gray-300 transition-colors">
            <div className="flex items-center justify-between mb-3">
              <p className="text-xs text-gray-500 font-medium">{label}</p>
              <Icon size={14} className="text-gray-400" />
            </div>
            <p className="text-2xl font-semibold text-gray-900 mb-0.5">{loading ? '—' : value}</p>
            <p className="text-xs text-gray-400">{sub}</p>
          </div>
        ))}
      </div>

      {/* Two columns */}
      <div className="grid grid-cols-5 gap-5">

        {/* Recent listings */}
        <div className="col-span-3">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-semibold text-gray-900">Recent Listings</h3>
            <a href="/properties" className="text-xs text-gray-400 hover:text-gray-700 flex items-center gap-1 transition-colors">
              View all <ExternalLink size={10} />
            </a>
          </div>
          <div className="border border-gray-200 rounded-lg overflow-hidden bg-white">
            <table className="w-full">
              <thead>
                <tr className="border-b border-gray-100 bg-gray-50">
                  <th className="text-left px-4 py-2.5 text-xs font-medium text-gray-500">Property</th>
                  <th className="text-left px-4 py-2.5 text-xs font-medium text-gray-500">City</th>
                  <th className="text-left px-4 py-2.5 text-xs font-medium text-gray-500">Price</th>
                  <th className="text-left px-4 py-2.5 text-xs font-medium text-gray-500">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-50">
                {loading ? (
                  <tr><td colSpan={4} className="px-4 py-8 text-center text-xs text-gray-400">Loading…</td></tr>
                ) : recentProperties.length === 0 ? (
                  <tr><td colSpan={4} className="px-4 py-8 text-center text-xs text-gray-400">No properties yet</td></tr>
                ) : recentProperties.map(p => (
                  <tr key={p.id} onClick={() => setDetail(p)} className="hover:bg-gray-50/50 transition-colors cursor-pointer">
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2.5">
                        <div className="w-8 h-8 rounded-md overflow-hidden bg-gray-100 flex-shrink-0">
                          {p.images?.[0]
                            ? <img src={p.images[0]} alt="" className="w-full h-full object-cover" />
                            : <div className="w-full h-full flex items-center justify-center"><Building2 size={12} className="text-gray-300" /></div>
                          }
                        </div>
                        <span className="text-sm text-gray-800 font-medium truncate max-w-[160px]">{p.title}</span>
                      </div>
                    </td>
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
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Inquiries */}
        <div className="col-span-2">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-semibold text-gray-900">Inquiries</h3>
            <a href="/inquiries" className="text-xs text-gray-400 hover:text-gray-700 flex items-center gap-1 transition-colors">
              View all <ExternalLink size={10} />
            </a>
          </div>
          <div className="border border-gray-200 rounded-lg overflow-hidden bg-white divide-y divide-gray-100">
            {loading ? (
              <div className="px-4 py-8 text-center text-xs text-gray-400">Loading…</div>
            ) : recentInquiries.length === 0 ? (
              <div className="px-4 py-8 text-center text-xs text-gray-400">No inquiries yet</div>
            ) : recentInquiries.map(inq => (
              <div key={inq.id} className="px-4 py-3">
                <div className="flex items-center justify-between mb-1">
                  <p className="text-sm font-medium text-gray-800">{inq.phone ?? 'No contact'}</p>
                  <StatusBadge status={inq.status} />
                </div>
                {inq.propertyTitle && <p className="text-xs text-gray-400 truncate mb-1">{inq.propertyTitle}</p>}
                <p className="text-xs text-gray-500 line-clamp-2 leading-relaxed">{inq.message}</p>
                <p className="text-[10px] text-gray-300 mt-1.5 font-mono">
                  {new Date(inq.created_at).toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })}
                </p>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Property detail slide-over */}
      {detail && (
        <div className="fixed inset-0 z-50 flex">
          <div className="flex-1 bg-black/30" onClick={() => setDetail(null)} />
          <div className="w-[480px] bg-white flex flex-col shadow-2xl border-l border-gray-200 h-full">

            <div className="flex items-center justify-between px-6 py-4 border-b border-gray-200 flex-shrink-0">
              <div className="flex items-center gap-2">
                <TypeBadge type={detail.type} />
                <PropertyStatusPicker
                  status={detail.status}
                  onChange={s => updatePropertyStatus(detail.id, s)}
                />
                {detail.featured && <span className="flex items-center gap-1 text-xs text-amber-500 font-semibold"><Star size={11} className="fill-amber-400" />Featured</span>}
              </div>
              <button onClick={() => setDetail(null)} className="w-7 h-7 flex items-center justify-center rounded-md hover:bg-gray-100 text-gray-400 hover:text-gray-700 transition-colors">
                <X size={16} />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto">
              {(detail.images ?? []).length > 0 && (
                <div className="bg-gray-100">
                  <div className="h-52 w-full overflow-hidden">
                    <img src={detail.images[0]} alt={detail.title} className="w-full h-full object-cover" />
                  </div>
                  {detail.images.length > 1 && (
                    <div className="flex gap-1.5 p-2 overflow-x-auto bg-gray-50 border-b border-gray-100">
                      {detail.images.map((url: string, i: number) => (
                        <img
                          key={i}
                          src={url}
                          alt=""
                          className={`w-16 h-16 flex-shrink-0 rounded-md object-cover cursor-pointer transition-all ${i === 0 ? 'ring-2 ring-[#3ECF8E]' : 'opacity-70 hover:opacity-100'}`}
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
                  <p className="text-sm font-bold text-gray-900 capitalize">{detail.listing_type === 'lease' ? 'For Lease' : 'For Sale'}</p>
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
                  {detail.agent?.name && <DRow icon={<Tag size={13} />} label="Agent" value={detail.agent.name} />}
                  {detail.parking_spaces && <DRow icon={<Car size={13} />} label="Parking" value={`${detail.parking_spaces} spaces`} />}
                  {detail.year_built && <DRow icon={<Calendar size={13} />} label="Year built" value={detail.year_built} />}
                  {detail.zoning && <DRow icon={<Building2 size={13} />} label="Zoning" value={detail.zoning} />}
                </div>
              </div>

              <div className="px-6 py-4">
                <p className="text-xs text-gray-400">Listed {new Date(detail.created_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' })}</p>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

function DRow({ icon, label, value }: { icon: React.ReactNode; label: string; value: any }) {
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
    apartment: 'bg-blue-50 text-blue-700', house: 'bg-purple-50 text-purple-700',
    villa: 'bg-orange-50 text-orange-700', land: 'bg-green-50 text-green-700',
    orr_plot: 'bg-indigo-50 text-indigo-700', commercial: 'bg-violet-50 text-violet-700',
  }
  return <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${map[type] ?? 'bg-gray-100 text-gray-600'}`}>{typeLabel(type)}</span>
}

function StatusBadge({ status }: { status: string }) {
  const map: Record<string, string> = {
    active: 'bg-green-50 text-green-700 border border-green-200',
    pending: 'bg-amber-50 text-amber-700 border border-amber-200',
    contacted: 'bg-blue-50 text-blue-700 border border-blue-200',
    sold: 'bg-gray-100 text-gray-500 border border-gray-200',
    leased: 'bg-purple-50 text-purple-700 border border-purple-200',
    resolved: 'bg-green-50 text-green-700 border border-green-200',
    closed: 'bg-gray-100 text-gray-500 border border-gray-200',
  }
  return (
    <span className={`inline-flex px-1.5 py-0.5 rounded text-[10px] font-medium capitalize ${map[status] ?? 'bg-gray-100 text-gray-500 border border-gray-200'}`}>
      {status}
    </span>
  )
}
