import { useEffect, useRef, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { supabaseAdmin } from '../lib/supabase'
import { useAuth } from '../context/AuthContext'
import { Search, MessageSquare, ChevronDown, ChevronUp, Phone, Check, Copy, UserPlus, X, Building2, ExternalLink } from 'lucide-react'

const STATUS_OPTIONS = ['pending', 'answered', 'closed']

const STATUS_STYLE: Record<string, string> = {
  pending:  'bg-amber-50 text-amber-700 border border-amber-200',
  answered: 'bg-green-50 text-green-700 border border-green-200',
  closed:   'bg-gray-100 text-gray-500 border border-gray-200',
}

// properties.user_id has no guaranteed FK metadata for PostgREST to auto-embed,
// so the agent's name is looked up separately and attached to each row.
async function attachAgentNames(list: any[]) {
  const ids = [...new Set(list.map(r => r.property?.user_id).filter(Boolean))]
  if (!ids.length) return list
  const { data } = await supabaseAdmin.from('profiles').select('id,name').in('id', ids)
  const nameById = new Map((data ?? []).map((p: any) => [p.id, p.name]))
  return list.map(r =>
    r.property ? { ...r, property: { ...r.property, agent_name: nameById.get(r.property.user_id) ?? null } } : r
  )
}

export default function Inquiries() {
  const navigate = useNavigate()
  const { role, session } = useAuth()
  // Agents only ever see inquiries on their own listings
  const agentId = role === 'agent' ? session?.user?.id : null
  const [searchParams, setSearchParams] = useSearchParams()
  const [rows, setRows] = useState<any[]>([])
  const [search, setSearch] = useState('')
  const [filter, setFilter] = useState('all')
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [detail, setDetail] = useState<any>(null)
  const [updating, setUpdating] = useState(false)
  const [callerInput, setCallerInput] = useState('')
  const [savingCaller, setSavingCaller] = useState(false)
  const [agentFilter, setAgentFilter] = useState('')   // '' = all agents
  const [agentOptions, setAgentOptions] = useState<any[]>([])

  // Agents are profiles with role 'agent'; an inquiry belongs to whichever
  // agent owns the property it was made against.
  useEffect(() => {
    if (agentId) return   // every row is already theirs; nothing to filter by
    supabaseAdmin.from('profiles').select('id, name, email').eq('role', 'agent').order('name')
      .then(({ data, error }) => {
        if (error) { console.error('Agent options load error:', error); return }
        setAgentOptions(data ?? [])
      })
  }, [agentId])

  async function load() {
    setLoading(true)
    setLoadError(null)
    // `!inner` makes the property join a filter rather than an optional embed,
    // so scoping an agent to their own listings happens in SQL, not after the
    // fact — otherwise they'd still receive every row over the wire.
    let query = supabaseAdmin
      .from('inquiries')
      .select(
        agentId
          ? '*, property:properties!inner(id, title, city, contact_phone, owner_contact, images, user_id)'
          : '*, property:properties(id, title, city, contact_phone, owner_contact, images, user_id)'
      )
      .order('created_at', { ascending: false })
    if (agentId) query = query.eq('property.user_id', agentId)
    if (filter !== 'all') query = query.eq('status', filter)

    const { data, error } = await query
    if (error) {
      console.error('Inquiries load error:', error)
      setLoadError(`${error.message} (code: ${error.code})`)
    }
    setRows(await attachAgentNames(data ?? []))
    setLoading(false)
  }

  useEffect(() => { load() }, [filter])

  async function updateStatus(id: string, status: string) {
    setUpdating(true)
    const { error } = await supabaseAdmin.from('inquiries').update({ status }).eq('id', id)
    if (error) alert(`Failed to update: ${error.message}`)
    else setDetail((d: any) => d ? { ...d, status } : d)
    setUpdating(false)
    load()
  }

  async function saveCallerPhone(id: string) {
    if (!callerInput.trim()) return
    setSavingCaller(true)
    const { error } = await supabaseAdmin.from('inquiries').update({ caller_phone: callerInput.trim() }).eq('id', id)
    if (error) { alert(`Failed to save: ${error.message}`); setSavingCaller(false); return }
    setDetail((d: any) => d ? { ...d, caller_phone: callerInput.trim() } : d)
    setSavingCaller(false)
    load()
  }

  function openDetail(inq: any) {
    setDetail(inq)
    setCallerInput(inq.caller_phone ?? '')
  }

  // Deep-link support: open a specific inquiry via ?inquiryId=... (e.g. from Dashboard)
  useEffect(() => {
    const inquiryId = searchParams.get('inquiryId')
    if (!inquiryId) return
    supabaseAdmin
      .from('inquiries')
      .select('*, property:properties(id, title, city, contact_phone, owner_contact, images, user_id)')
      .eq('id', inquiryId)
      .single()
      .then(async ({ data, error }) => {
        if (error) { console.error('Deep-link inquiry load error:', error); return }
        if (data) {
          const [withName] = await attachAgentNames([data])
          openDetail(withName)
        }
      })
    setSearchParams(prev => { prev.delete('inquiryId'); return prev }, { replace: true })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const filtered = rows.filter(r => {
    const matchesSearch =
      (r.property?.title ?? '').toLowerCase().includes(search.toLowerCase()) ||
      (r.phone ?? '').toLowerCase().includes(search.toLowerCase())
    const matchesAgent = !agentFilter || r.property?.user_id === agentFilter
    return matchesSearch && matchesAgent
  })

  return (
    <div className="p-6 max-w-6xl">
      <div className="flex items-center justify-between mb-6">
        <div>
          <h2 className="text-base font-semibold text-gray-900">Inquiries</h2>
          <p className="text-sm text-gray-500 mt-0.5">
            {agentFilter ? filtered.length : rows.length} {filter !== 'all' ? filter : 'total'} inquiries
          </p>
        </div>
        <div className="flex items-center gap-1.5">
          {agentOptions.length > 0 && (
            <select
              value={agentFilter}
              onChange={e => setAgentFilter(e.target.value)}
              className={`px-2.5 py-1 rounded text-xs font-medium border transition-colors focus:outline-none focus:ring-2 focus:ring-[#3ECF8E]/20 mr-1 ${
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
          {['all', ...STATUS_OPTIONS].map(s => (
            <button
              key={s}
              onClick={() => setFilter(s)}
              className={`px-2.5 py-1 rounded text-xs font-medium capitalize transition-colors ${filter === s ? 'bg-[#3ECF8E] text-white' : 'bg-white border border-gray-200 text-gray-500 hover:bg-gray-50'}`}
            >
              {s}
            </button>
          ))}
        </div>
      </div>

      {/* Search */}
      <div className="relative mb-4">
        <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
        <input
          className="w-full pl-8 pr-4 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-[#3ECF8E]/20 focus:border-[#3ECF8E]"
          placeholder="Search by property or phone…"
          value={search}
          onChange={e => setSearch(e.target.value)}
        />
      </div>

      {loadError && (
        <div className="mb-4 bg-red-50 border border-red-200 rounded-lg px-4 py-3 text-xs text-red-700">
          <strong>Error:</strong> {loadError}
        </div>
      )}

      {/* Table */}
      <div className="border border-gray-200 rounded-lg overflow-hidden bg-white">
        <table className="w-full">
          <thead>
            <tr className="border-b border-gray-100 bg-gray-50">
              <th className="text-left px-4 py-2.5 text-xs font-medium text-gray-500">Property</th>
              {!agentId && <th className="text-left px-4 py-2.5 text-xs font-medium text-gray-500">Agent</th>}
              <th className="text-left px-4 py-2.5 text-xs font-medium text-gray-500">Phone</th>
              <th className="text-left px-4 py-2.5 text-xs font-medium text-gray-500">Message</th>
              <th className="text-left px-4 py-2.5 text-xs font-medium text-gray-500">Status</th>
              <th className="text-left px-4 py-2.5 text-xs font-medium text-gray-500">Date</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-50">
            {loading ? (
              <tr><td colSpan={agentId ? 5 : 6} className="px-4 py-8 text-center text-xs text-gray-400">Loading…</td></tr>
            ) : filtered.length === 0 ? (
              <tr><td colSpan={agentId ? 5 : 6} className="px-4 py-8 text-center text-xs text-gray-400">No inquiries found</td></tr>
            ) : filtered.map(inq => (
              <tr
                key={inq.id}
                onClick={() => openDetail(inq)}
                className="hover:bg-gray-50/50 transition-colors cursor-pointer"
              >
                <td className="px-4 py-3">
                  <div className="flex items-center gap-2">
                    <div className={`w-7 h-7 rounded-md flex items-center justify-center flex-shrink-0 ${
                      inq.type === 'call' ? 'bg-green-50'
                      : inq.type === 'whatsapp' ? 'bg-[#25D366]/10'
                      : 'bg-[#3ECF8E]/10'}`}>
                      {inq.type === 'call'
                        ? <Phone size={13} className="text-green-600" />
                        : <MessageSquare size={13} className="text-[#3ECF8E]" />}
                    </div>
                    <div>
                      <p className="text-sm text-gray-800 font-medium truncate max-w-[160px]">
                        {inq.property?.title ?? 'Unknown'}
                      </p>
                      {inq.property?.city && <p className="text-xs text-gray-400">{inq.property.city}</p>}
                    </div>
                  </div>
                </td>
                {!agentId && (
                  <td className="px-4 py-3 text-xs text-gray-500 whitespace-nowrap">
                    {inq.property?.agent_name ?? 'Unassigned'}
                  </td>
                )}
                <td className="px-4 py-3 text-sm text-gray-700">{inq.phone ?? '—'}</td>
                <td className="px-4 py-3 text-xs text-gray-500 max-w-[200px]">
                  <p className="truncate">{inq.message ?? '—'}</p>
                </td>
                <td className="px-4 py-3">
                  <span className={`inline-flex px-1.5 py-0.5 rounded text-[10px] font-medium capitalize ${STATUS_STYLE[inq.status] ?? 'bg-gray-100 text-gray-500 border border-gray-200'}`}>
                    {inq.status}
                  </span>
                </td>
                <td className="px-4 py-3 text-xs text-gray-400 whitespace-nowrap">
                  {new Date(inq.created_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Detail slide-over */}
      {detail && (
        <div className="fixed inset-0 z-50 flex">
          <div className="flex-1 bg-black/30" onClick={() => setDetail(null)} />
          <div className="w-[420px] bg-white flex flex-col shadow-2xl border-l border-gray-200 h-full">

            <div className="flex items-center justify-between px-6 py-4 border-b border-gray-200 flex-shrink-0">
              <div className="flex items-center gap-2">
                <span className={`inline-flex px-1.5 py-0.5 rounded text-[10px] font-medium capitalize ${STATUS_STYLE[detail.status] ?? 'bg-gray-100 text-gray-500 border border-gray-200'}`}>
                  {detail.status}
                </span>
                {detail.type === 'call' && (
                  <span className="inline-flex px-1.5 py-0.5 rounded text-[10px] font-medium bg-green-50 text-green-700 border border-green-200">Call</span>
                )}
              </div>
              <button onClick={() => setDetail(null)} className="w-7 h-7 flex items-center justify-center rounded-md hover:bg-gray-100 text-gray-400 hover:text-gray-700">
                <X size={16} />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto divide-y divide-gray-100">

              {/* Property */}
              <div className="px-6 py-4">
                <p className="text-[10px] font-semibold text-gray-400 uppercase tracking-wider mb-2">Property</p>
                <div className="flex items-center gap-3">
                  <div className="w-11 h-11 rounded-lg overflow-hidden bg-gray-100 flex-shrink-0">
                    {(detail.property?.images ?? [])[0]
                      ? <img src={detail.property.images[0]} alt="" className="w-full h-full object-cover" />
                      : <div className="w-full h-full flex items-center justify-center"><Building2 size={16} className="text-gray-300" /></div>}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold text-gray-900 truncate">{detail.property?.title ?? '—'}</p>
                    {detail.property?.city && <p className="text-xs text-gray-400 mt-0.5">{detail.property.city}</p>}
                  </div>
                  {detail.property?.id && (
                    <button
                      onClick={() => navigate(`/properties?propertyId=${detail.property.id}`)}
                      className="flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-[#3ECF8E] hover:bg-[#3ECF8E]/10 rounded-md transition-colors flex-shrink-0"
                    >
                      View <ExternalLink size={11} />
                    </button>
                  )}
                </div>
              </div>

              {/* Message */}
              <div className="px-6 py-4">
                <p className="text-[10px] font-semibold text-gray-400 uppercase tracking-wider mb-2">Message</p>
                <p className="text-sm text-gray-700 leading-relaxed">{detail.message ?? '—'}</p>
              </div>

              {/* Contact */}
              <div className="px-6 py-4">
                <p className="text-[10px] font-semibold text-gray-400 uppercase tracking-wider mb-3">Contact</p>
                <div className="space-y-2">
                  {detail.phone && (
                    <div className="flex items-center gap-2">
                      <Phone size={13} className="text-gray-400 flex-shrink-0" />
                      <span className="text-[10px] font-semibold text-gray-400 uppercase w-12">Buyer</span>
                      <a href={`tel:${detail.phone}`} className="text-sm font-medium text-gray-800 hover:text-[#3ECF8E]">{detail.phone}</a>
                      <CopyButton text={detail.phone} />
                    </div>
                  )}
                  {detail.property?.owner_contact && (
                    <div className="flex items-center gap-2">
                      <Phone size={13} className="text-[#3ECF8E] flex-shrink-0" />
                      <span className="text-[10px] font-semibold text-gray-400 uppercase w-12">Owner</span>
                      <a href={`tel:${detail.property.owner_contact}`} className="text-sm font-medium text-gray-800 hover:text-[#3ECF8E]">{detail.property.owner_contact}</a>
                      <CopyButton text={detail.property.owner_contact} />
                    </div>
                  )}
                  {detail.property?.contact_phone && (
                    <div className="flex items-center gap-2">
                      <Phone size={13} className="text-amber-500 flex-shrink-0" />
                      <span className="text-[10px] font-semibold text-gray-400 uppercase w-12">Agent</span>
                      {detail.property.agent_name && (
                        <span className="text-sm font-medium text-gray-800">{detail.property.agent_name} ·</span>
                      )}
                      <a href={`tel:${detail.property.contact_phone}`} className="text-sm font-medium text-gray-800 hover:text-[#3ECF8E]">{detail.property.contact_phone}</a>
                      <CopyButton text={detail.property.contact_phone} />
                    </div>
                  )}
                  {detail.type === 'call' && (
                    <div className="mt-3">
                      <p className="text-[10px] font-semibold text-gray-400 uppercase tracking-wider mb-1.5">Caller's number</p>
                      {detail.caller_phone && (
                        <div className="flex items-center gap-2 mb-2">
                          <Phone size={13} className="text-green-500" />
                          <span className="text-sm font-medium text-gray-800">{detail.caller_phone}</span>
                          <CopyButton text={detail.caller_phone} />
                          <a
                            href={`data:text/vcard;charset=utf-8,BEGIN:VCARD%0AVERSION:3.0%0ATEL:${encodeURIComponent(detail.caller_phone)}%0AEND:VCARD`}
                            download={`${detail.caller_phone}.vcf`}
                            className="w-6 h-6 flex items-center justify-center rounded hover:bg-gray-100 text-gray-400"
                          >
                            <UserPlus size={13} />
                          </a>
                        </div>
                      )}
                      <div className="flex gap-2">
                        <input
                          type="tel"
                          placeholder="Enter caller's number"
                          value={callerInput}
                          onChange={e => setCallerInput(e.target.value)}
                          className="flex-1 text-sm border border-gray-200 rounded-lg px-3 py-1.5 focus:outline-none focus:ring-2 focus:ring-[#3ECF8E]/20"
                        />
                        <button
                          onClick={() => saveCallerPhone(detail.id)}
                          disabled={savingCaller}
                          className="px-3 py-1.5 text-xs font-semibold bg-[#3ECF8E] text-white rounded-lg hover:bg-[#35b87d] disabled:opacity-50"
                        >
                          {savingCaller ? '…' : 'Save'}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {/* Status */}
              <div className="px-6 py-4">
                <p className="text-[10px] font-semibold text-gray-400 uppercase tracking-wider mb-2">Update status</p>
                <div className="flex gap-1.5 flex-wrap">
                  {STATUS_OPTIONS.map(s => (
                    <button
                      key={s}
                      disabled={updating || detail.status === s}
                      onClick={() => updateStatus(detail.id, s)}
                      className={`px-2.5 py-1 rounded text-xs font-medium capitalize transition-colors disabled:opacity-50 ${detail.status === s ? 'bg-[#3ECF8E] text-white' : 'bg-white border border-gray-200 text-gray-500 hover:bg-gray-50'}`}
                    >
                      {s}
                    </button>
                  ))}
                </div>
              </div>

              {/* Meta */}
              <div className="px-6 py-4">
                <p className="text-xs text-gray-400">
                  Received {new Date(detail.created_at).toLocaleString('en-IN', { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' })}
                </p>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false)
  return (
    <button
      title="Copy"
      onClick={() => { navigator.clipboard.writeText(text); setCopied(true); setTimeout(() => setCopied(false), 1500) }}
      className="w-6 h-6 flex items-center justify-center rounded hover:bg-gray-100 text-gray-400 hover:text-gray-700 transition-colors"
    >
      {copied ? <Check size={12} className="text-green-500" /> : <Copy size={12} />}
    </button>
  )
}
