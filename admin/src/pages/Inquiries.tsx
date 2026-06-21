import { useEffect, useRef, useState } from 'react'
import { supabase, supabaseAdmin } from '../lib/supabase'
import { Search, MessageSquare, ChevronDown, ChevronUp, Phone, Check, Copy, UserPlus } from 'lucide-react'

const STATUS_OPTIONS = ['pending', 'answered', 'closed']

export default function Inquiries() {
  const [rows, setRows] = useState<any[]>([])
  const [search, setSearch] = useState('')
  const [filter, setFilter] = useState('all')
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [expanded, setExpanded] = useState<string | null>(null)
  const [updating, setUpdating] = useState<string | null>(null)
  const [callerInputs, setCallerInputs] = useState<Record<string, string>>({})
  const [savingCaller, setSavingCaller] = useState<string | null>(null)

  async function load() {
    setLoading(true)
    setLoadError(null)
    const query = supabaseAdmin
      .from('inquiries')
      .select('*, property:properties(title, city, contact_phone)')
      .order('created_at', { ascending: false })
    const { data, error } = filter !== 'all' ? await query.eq('status', filter) : await query
    if (error) {
      console.error('Inquiries load error:', error)
      setLoadError(`${error.message} (code: ${error.code})`)
    }
    setRows(data ?? [])
    setLoading(false)
  }

  useEffect(() => { load() }, [filter])

  async function saveCallerPhone(id: string) {
    const phone = callerInputs[id]?.trim()
    if (!phone) return
    setSavingCaller(id)
    const { error } = await supabaseAdmin.from('inquiries').update({ caller_phone: phone }).eq('id', id)
    if (error) { alert(`Failed to save: ${error.message}`); setSavingCaller(null); return }
    setSavingCaller(null)
    load()
  }

  async function updateStatus(id: string, status: string) {
    setUpdating(id)
    const { error } = await supabaseAdmin.from('inquiries').update({ status }).eq('id', id)
    if (error) {
      console.error('Status update failed:', error)
      alert(`Failed to update status: ${error.message}`)
    }
    setUpdating(null)
    load()
  }

  const filtered = rows.filter(r =>
    (r.property?.title ?? '').toLowerCase().includes(search.toLowerCase()) ||
    (r.phone ?? '').toLowerCase().includes(search.toLowerCase())
  )

  return (
    <div className="p-8">
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-gray-900">Inquiries</h1>
        <p className="text-gray-500 mt-1">{rows.length} {filter !== 'all' ? filter : 'total'} inquiries</p>
      </div>

      <div className="flex gap-4 mb-5">
        <div className="relative flex-1">
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
          <input
            className="w-full pl-9 pr-4 py-2.5 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-primary/30"
            placeholder="Search by property or contact…"
            value={search}
            onChange={e => setSearch(e.target.value)}
          />
        </div>
        <div className="flex gap-2">
          {['all', ...STATUS_OPTIONS].map(s => (
            <button
              key={s}
              onClick={() => setFilter(s)}
              className={`px-3 py-1.5 rounded-md text-xs font-medium capitalize transition-colors ${filter === s ? 'bg-[#3ECF8E] text-white' : 'bg-white border border-gray-200 text-gray-500 hover:bg-gray-50'}`}
            >
              {s}
            </button>
          ))}
        </div>
      </div>

      {loadError && (
        <div className="mb-4 bg-red-50 border border-red-200 rounded-xl px-4 py-3 text-sm text-red-700">
          <strong>Error loading inquiries:</strong> {loadError}
          <br /><span className="text-xs text-red-500">Try running in Supabase SQL Editor: <code>GRANT SELECT, UPDATE ON public.inquiries TO service_role;</code></span>
        </div>
      )}

      <div className="space-y-3">
        {loading ? (
          <div className="py-20 text-center text-gray-400">Loading…</div>
        ) : filtered.length === 0 ? (
          <div className="py-20 text-center text-gray-400">No inquiries found</div>
        ) : filtered.map(inq => (
          <div key={inq.id} className="bg-white rounded-2xl shadow-sm border border-gray-100">
            <div
              className="flex items-center justify-between px-6 py-4 cursor-pointer hover:bg-gray-50 transition-colors"
              onClick={() => setExpanded(expanded === inq.id ? null : inq.id)}
            >
              <div className="flex items-center gap-4">
                <div className={`w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0 ${inq.type === 'call' ? 'bg-green-50' : 'bg-primary/10'}`}>
                  {inq.type === 'call'
                    ? <Phone size={16} className="text-green-600" />
                    : <MessageSquare size={16} className="text-primary" />}
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <p className="font-semibold text-gray-900 text-sm">
                      {inq.property?.title ?? inq.property_id ?? 'Unknown property'}
                    </p>
                    {inq.type === 'call' && (
                      <span className="text-[10px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded bg-green-100 text-green-700">Call</span>
                    )}
                  </div>
                  <p className="text-xs text-gray-400 mt-0.5">
                    {inq.property?.city} · {inq.phone ?? 'No phone'} ·{' '}
                    {new Date(inq.created_at).toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-3">
                {expanded === inq.id ? <ChevronUp size={16} className="text-gray-400" /> : <ChevronDown size={16} className="text-gray-400" />}
              </div>
            </div>
            {expanded === inq.id && (
              <div className="px-6 pb-5 border-t border-gray-50 pt-4">
                <div className="grid grid-cols-2 gap-6">
                  <div>
                    <p className="text-xs font-semibold text-gray-400 uppercase tracking-wider mb-2">Message</p>
                    <p className="text-sm text-gray-700 leading-relaxed whitespace-pre-line">{inq.message ?? '—'}</p>
                    {inq.type && (
                      <p className="mt-2 text-xs text-gray-400">Type: <span className="capitalize font-medium text-gray-600">{inq.type}</span></p>
                    )}
                    {inq.preferred_contact && (
                      <p className="text-xs text-gray-400">Preferred contact: <span className="capitalize font-medium text-gray-600">{inq.preferred_contact}</span></p>
                    )}
                  </div>
                  <div>
                    <p className="text-xs font-semibold text-gray-400 uppercase tracking-wider mb-2">Contact</p>
                    {inq.type === 'call' && (
                      <div className="mb-3">
                        <p className="text-xs text-gray-400 mb-1">Caller's number</p>
                        {inq.caller_phone ? (
                          <div className="flex items-center gap-2">
                            <Phone size={13} className="text-green-500" />
                            <span className="text-sm font-medium text-gray-800">{inq.caller_phone}</span>
                            <CopyButton text={inq.caller_phone} />
                            <a
                              href={`data:text/vcard;charset=utf-8,BEGIN:VCARD%0AVERSION:3.0%0ATEL:${encodeURIComponent(inq.caller_phone)}%0AEND:VCARD`}
                              download={`${inq.caller_phone}.vcf`}
                              title="Save to contacts"
                              className="w-6 h-6 flex items-center justify-center rounded hover:bg-gray-100 text-gray-400 hover:text-gray-700 transition-colors"
                            >
                              <UserPlus size={13} />
                            </a>
                            <button
                              onClick={() => setCallerInputs(p => ({ ...p, [inq.id]: inq.caller_phone }))}
                              className="text-xs text-gray-400 hover:text-gray-600 underline"
                            >edit</button>
                          </div>
                        ) : null}
                        {(!inq.caller_phone || callerInputs[inq.id] !== undefined) && (
                          <div className="flex items-center gap-2 mt-1">
                            <input
                              type="tel"
                              placeholder="Enter caller's number"
                              value={callerInputs[inq.id] ?? ''}
                              onChange={e => setCallerInputs(p => ({ ...p, [inq.id]: e.target.value }))}
                              className="flex-1 text-sm border border-gray-200 rounded-lg px-3 py-1.5 focus:outline-none focus:ring-2 focus:ring-primary/30"
                            />
                            <button
                              onClick={() => saveCallerPhone(inq.id)}
                              disabled={savingCaller === inq.id}
                              className="px-3 py-1.5 text-xs font-semibold bg-[#3ECF8E] text-white rounded-lg hover:bg-[#35b87d] disabled:opacity-50 transition-colors"
                            >
                              {savingCaller === inq.id ? 'Saving…' : 'Save'}
                            </button>
                          </div>
                        )}
                      </div>
                    )}
                    <div className="space-y-1.5 text-sm">
                      {inq.phone && (
                        <div className="flex items-center gap-2">
                          <Phone size={13} className="text-gray-400" />
                          <span className="text-[11px] font-semibold text-gray-400 uppercase tracking-wider">Buyer</span>
                          <a href={`tel:${inq.phone}`} className="text-gray-700 hover:text-primary transition-colors text-sm font-medium">{inq.phone}</a>
                          <CopyButton text={inq.phone} />
                        </div>
                      )}
                      {inq.property?.contact_phone && (
                        <div className="flex items-center gap-2">
                          <Phone size={13} className="text-[#3ECF8E]" />
                          <span className="text-[11px] font-semibold text-gray-400 uppercase tracking-wider">Seller</span>
                          <a href={`tel:${inq.property.contact_phone}`} className="text-gray-700 hover:text-primary transition-colors text-sm font-medium">{inq.property.contact_phone}</a>
                          <CopyButton text={inq.property.contact_phone} />
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  )
}

function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false)
  return (
    <button
      title="Copy number"
      onClick={() => { navigator.clipboard.writeText(text); setCopied(true); setTimeout(() => setCopied(false), 1500) }}
      className="w-6 h-6 flex items-center justify-center rounded hover:bg-gray-100 text-gray-400 hover:text-gray-700 transition-colors"
    >
      {copied ? <Check size={13} className="text-green-500" /> : <Copy size={13} />}
    </button>
  )
}

function StatusPicker({ status, onChange, onClick, disabled }: {
  status: string; onChange: (s: string) => void; onClick?: any; disabled?: boolean
}) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    function handle(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false)
    }
    if (open) document.addEventListener('mousedown', handle)
    return () => document.removeEventListener('mousedown', handle)
  }, [open])

  const badge: Record<string, string> = {
    pending:  'bg-yellow-50 text-yellow-700 border-yellow-200',
    replied:  'bg-blue-50 text-blue-700 border-blue-200',
    answered: 'bg-green-50 text-green-700 border-green-200',
    closed:   'bg-gray-100 text-gray-500 border-gray-200',
  }
  const dot: Record<string, string> = {
    pending:  'bg-yellow-400',
    replied:  'bg-blue-400',
    answered: 'bg-green-400',
    closed:   'bg-gray-400',
  }

  return (
    <div ref={ref} className="relative" onClick={onClick}>
      <button
        type="button"
        disabled={disabled}
        onClick={() => setOpen(o => !o)}
        className={`flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-xs font-semibold capitalize transition-colors disabled:opacity-50 ${badge[status] ?? 'bg-gray-100 text-gray-600 border-gray-200'}`}
      >
        <span className={`w-1.5 h-1.5 rounded-full ${dot[status] ?? 'bg-gray-400'}`} />
        {status}
        <ChevronDown size={11} className={`transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>

      {open && (
        <div className="absolute right-0 top-8 z-[200] bg-white border border-gray-200 rounded-xl shadow-lg overflow-hidden w-36">
          {STATUS_OPTIONS.map(s => (
            <button
              key={s}
              type="button"
              onClick={() => { onChange(s); setOpen(false) }}
              className={`w-full flex items-center justify-between px-3 py-2.5 text-xs font-medium capitalize transition-colors hover:bg-gray-50 ${s === status ? 'text-[#3ECF8E]' : 'text-gray-700'}`}
            >
              <div className="flex items-center gap-2">
                <span className={`w-2 h-2 rounded-full ${dot[s] ?? 'bg-gray-400'}`} />
                {s}
              </div>
              {s === status && <Check size={12} className="text-[#3ECF8E]" />}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
