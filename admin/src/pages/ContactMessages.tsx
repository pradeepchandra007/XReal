import { useEffect, useState } from 'react'
import { supabaseAdmin } from '../lib/supabase'
import { Search, Phone, X, Check, Copy } from 'lucide-react'

const STATUS_OPTIONS = ['new', 'read', 'replied']

const STATUS_STYLE: Record<string, string> = {
  new:     'bg-amber-50 text-amber-700 border border-amber-200',
  read:    'bg-blue-50 text-blue-700 border border-blue-200',
  replied: 'bg-green-50 text-green-700 border border-green-200',
}

export default function ContactMessages() {
  const [rows, setRows] = useState<any[]>([])
  const [search, setSearch] = useState('')
  const [filter, setFilter] = useState('all')
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [detail, setDetail] = useState<any>(null)
  const [updating, setUpdating] = useState(false)

  async function load() {
    setLoading(true)
    setLoadError(null)
    const query = supabaseAdmin.from('contact_messages').select('*').order('created_at', { ascending: false })
    const { data, error } = filter !== 'all' ? await query.eq('status', filter) : await query
    if (error) {
      console.error('Contact messages load error:', error)
      setLoadError(`${error.message} (code: ${error.code})`)
    }
    setRows(data ?? [])
    setLoading(false)
  }

  useEffect(() => { load() }, [filter])

  async function updateStatus(id: string, status: string) {
    setUpdating(true)
    const { error } = await supabaseAdmin.from('contact_messages').update({ status }).eq('id', id)
    if (error) alert(`Failed to update: ${error.message}`)
    else setDetail((d: any) => d ? { ...d, status } : d)
    setUpdating(false)
    load()
  }

  function openDetail(msg: any) {
    setDetail(msg)
    // Mark as read the first time it's opened
    if (msg.status === 'new') updateStatus(msg.id, 'read')
  }

  const filtered = rows.filter(r =>
    (r.name ?? '').toLowerCase().includes(search.toLowerCase()) ||
    (r.phone ?? '').toLowerCase().includes(search.toLowerCase()) ||
    (r.subject ?? '').toLowerCase().includes(search.toLowerCase())
  )

  return (
    <div className="p-6 max-w-6xl">
      <div className="flex items-center justify-between mb-6">
        <div>
          <h2 className="text-base font-semibold text-gray-900">Contact Messages</h2>
          <p className="text-sm text-gray-500 mt-0.5">{rows.length} {filter !== 'all' ? filter : 'total'} messages</p>
        </div>
        <div className="flex gap-1.5">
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
          placeholder="Search by name, phone or subject…"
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
              <th className="text-left px-4 py-2.5 text-xs font-medium text-gray-500">From</th>
              <th className="text-left px-4 py-2.5 text-xs font-medium text-gray-500">Contact</th>
              <th className="text-left px-4 py-2.5 text-xs font-medium text-gray-500">Subject</th>
              <th className="text-left px-4 py-2.5 text-xs font-medium text-gray-500">Message</th>
              <th className="text-left px-4 py-2.5 text-xs font-medium text-gray-500">Status</th>
              <th className="text-left px-4 py-2.5 text-xs font-medium text-gray-500">Date</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-50">
            {loading ? (
              <tr><td colSpan={6} className="px-4 py-8 text-center text-xs text-gray-400">Loading…</td></tr>
            ) : filtered.length === 0 ? (
              <tr><td colSpan={6} className="px-4 py-8 text-center text-xs text-gray-400">No messages found</td></tr>
            ) : filtered.map(msg => (
              <tr
                key={msg.id}
                onClick={() => openDetail(msg)}
                className="hover:bg-gray-50/50 transition-colors cursor-pointer"
              >
                <td className="px-4 py-3">
                  <div className="flex items-center gap-2">
                    <div className="w-7 h-7 rounded-md flex items-center justify-center flex-shrink-0 bg-[#3ECF8E]/10">
                      <Phone size={13} className="text-[#3ECF8E]" />
                    </div>
                    <p className="text-sm text-gray-800 font-medium truncate max-w-[160px]">{msg.name}</p>
                  </div>
                </td>
                <td className="px-4 py-3 whitespace-nowrap" onClick={e => e.stopPropagation()}>
                  {msg.phone ? (
                    <a href={`tel:${msg.phone}`} className="text-sm text-[#3ECF8E] hover:underline">{msg.phone}</a>
                  ) : msg.email ? (
                    <a href={`mailto:${msg.email}`} className="text-sm text-gray-500 hover:underline">{msg.email}</a>
                  ) : (
                    <span className="text-sm text-gray-400">—</span>
                  )}
                </td>
                <td className="px-4 py-3 text-sm text-gray-700 max-w-[160px]">
                  <p className="truncate">{msg.subject || '—'}</p>
                </td>
                <td className="px-4 py-3 text-xs text-gray-500 max-w-[220px]">
                  <p className="truncate">{msg.message}</p>
                </td>
                <td className="px-4 py-3">
                  <span className={`inline-flex px-1.5 py-0.5 rounded text-[10px] font-medium capitalize ${STATUS_STYLE[msg.status] ?? 'bg-gray-100 text-gray-500 border border-gray-200'}`}>
                    {msg.status}
                  </span>
                </td>
                <td className="px-4 py-3 text-xs text-gray-400 whitespace-nowrap">
                  {new Date(msg.created_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}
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
              <span className={`inline-flex px-1.5 py-0.5 rounded text-[10px] font-medium capitalize ${STATUS_STYLE[detail.status] ?? 'bg-gray-100 text-gray-500 border border-gray-200'}`}>
                {detail.status}
              </span>
              <button onClick={() => setDetail(null)} className="w-7 h-7 flex items-center justify-center rounded-md hover:bg-gray-100 text-gray-400 hover:text-gray-700">
                <X size={16} />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto divide-y divide-gray-100">

              {/* From */}
              <div className="px-6 py-4">
                <p className="text-[10px] font-semibold text-gray-400 uppercase tracking-wider mb-1">From</p>
                <p className="text-sm font-semibold text-gray-900">{detail.name}</p>
                {detail.phone && (
                  <div className="flex items-center gap-2 mt-1">
                    <a href={`tel:${detail.phone}`} className="text-sm text-[#3ECF8E] hover:underline">{detail.phone}</a>
                    <CopyButton text={detail.phone} />
                  </div>
                )}
                {detail.email && (
                  <div className="flex items-center gap-2 mt-1">
                    <a href={`mailto:${detail.email}`} className="text-sm text-gray-500 hover:underline">{detail.email}</a>
                    <CopyButton text={detail.email} />
                  </div>
                )}
              </div>

              {/* Subject */}
              {detail.subject && (
                <div className="px-6 py-4">
                  <p className="text-[10px] font-semibold text-gray-400 uppercase tracking-wider mb-1">Subject</p>
                  <p className="text-sm text-gray-800 font-medium">{detail.subject}</p>
                </div>
              )}

              {/* Message */}
              <div className="px-6 py-4">
                <p className="text-[10px] font-semibold text-gray-400 uppercase tracking-wider mb-2">Message</p>
                <p className="text-sm text-gray-700 leading-relaxed whitespace-pre-line">{detail.message}</p>
              </div>

              {/* Reply */}
              <div className="px-6 py-4">
                <a
                  href={`tel:${detail.phone}`}
                  onClick={() => updateStatus(detail.id, 'replied')}
                  className="flex items-center justify-center gap-2 w-full bg-[#3ECF8E] hover:bg-[#2db97d] text-white text-sm font-semibold py-2.5 rounded-lg transition-colors"
                >
                  <Phone size={14} /> Call Back
                </a>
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
