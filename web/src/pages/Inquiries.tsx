import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { MessageSquare, Phone, Building2, User } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../context/AuthContext'
import type { Inquiry } from '../types'

interface SentInquiry extends Inquiry {
  property?: { title: string; city: string; images: string[] }
}

interface ReceivedInquiry {
  id: string
  name: string
  email?: string
  phone?: string
  message: string
  type: string
  status: string
  created_at: string
  property_id: string
  property?: { title: string; city: string; images: string[] }
}

const STATUS_STYLE: Record<string, string> = {
  pending:  'bg-orange-50 text-orange-600 border border-orange-200',
  answered: 'bg-green-50 text-green-700 border border-green-200',
  closed:   'bg-gray-100 text-gray-500 border border-gray-200',
}

function StatusBadge({ status }: { status: string }) {
  return (
    <span className={`inline-flex px-1.5 py-0.5 rounded text-[10px] font-medium capitalize ${STATUS_STYLE[status] ?? STATUS_STYLE.pending}`}>
      {status === 'pending' ? 'Unread' : status}
    </span>
  )
}

export default function Inquiries() {
  const { user } = useAuth()
  const navigate = useNavigate()
  const [tab, setTab] = useState<'sent' | 'received'>('sent')
  const [sent, setSent] = useState<SentInquiry[]>([])
  const [received, setReceived] = useState<ReceivedInquiry[]>([])
  const [loading, setLoading] = useState(true)

  const fetchAll = async () => {
    if (!user) { setLoading(false); return }
    setLoading(true)

    const { data: sentData } = await supabase
      .from('inquiries')
      .select('*, property:properties(title, city, images)')
      .eq('user_id', user.id)
      .order('created_at', { ascending: false })

    const { data: myProps } = await supabase
      .from('properties').select('id').eq('user_id', user.id)

    const propIds = (myProps ?? []).map((p: any) => p.id)
    let receivedData: ReceivedInquiry[] = []
    if (propIds.length > 0) {
      const { data } = await supabase
        .from('inquiries')
        .select('*, property:properties(title, city, images)')
        .in('property_id', propIds)
        .order('created_at', { ascending: false })
      receivedData = (data ?? []) as ReceivedInquiry[]
    }

    setSent((sentData ?? []) as SentInquiry[])
    setReceived(receivedData)
    setLoading(false)
  }

  useEffect(() => { fetchAll() }, [user])

  const handlePhoneClick = async (e: React.MouseEvent, inqId: string) => {
    e.stopPropagation()
    const { error } = await supabase.from('inquiries').update({ status: 'answered' }).eq('id', inqId)
    if (error) { alert(`Could not mark as answered: ${error.message}`); return }
    setReceived(prev => prev.map(r => r.id === inqId ? { ...r, status: 'answered' } : r))
  }

  if (!user) {
    return (
      <div className="max-w-2xl mx-auto px-4 py-24 text-center">
        <div className="w-16 h-16 rounded-2xl bg-primary/10 flex items-center justify-center mx-auto mb-4">
          <MessageSquare size={32} className="text-primary" />
        </div>
        <h2 className="text-xl font-bold text-body mb-2">Track your inquiries</h2>
        <p className="text-secondary mb-6">Sign in to see messages you've sent and received.</p>
        <button onClick={() => navigate('/auth')} className="bg-primary hover:bg-primaryDk text-white px-6 py-2.5 rounded-xl font-semibold transition-colors">Sign In</button>
      </div>
    )
  }

  const unreadCount = received.filter(r => r.status === 'pending').length
  const list = tab === 'sent' ? sent : received

  return (
    <div className="max-w-4xl mx-auto px-4 py-10">
      <h1 className="text-xl font-bold text-body mb-5">Inquiries</h1>

      {/* Tabs */}
      <div className="flex gap-1.5 mb-5">
        <button onClick={() => setTab('sent')}
          className={`px-3 py-1.5 rounded text-xs font-medium transition-colors ${tab === 'sent' ? 'bg-primary text-white' : 'bg-white border border-border text-secondary hover:bg-surface2'}`}>
          Sent {sent.length > 0 && `(${sent.length})`}
        </button>
        <button onClick={() => setTab('received')}
          className={`flex items-center gap-1.5 px-3 py-1.5 rounded text-xs font-medium transition-colors ${tab === 'received' ? 'bg-primary text-white' : 'bg-white border border-border text-secondary hover:bg-surface2'}`}>
          Received
          {unreadCount > 0 && (
            <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded-full ${tab === 'received' ? 'bg-white/30 text-white' : 'bg-orange-500 text-white'}`}>{unreadCount}</span>
          )}
          {unreadCount === 0 && received.length > 0 && ` (${received.length})`}
        </button>
      </div>

      {loading ? (
        <div className="border border-border rounded-lg overflow-hidden">
          {[...Array(3)].map((_, i) => <div key={i} className="h-14 animate-pulse bg-surface2 border-b border-border last:border-0" />)}
        </div>
      ) : list.length === 0 ? (
        <div className="border border-border rounded-lg bg-white text-center py-20">
          <div className="w-12 h-12 rounded-xl bg-primary/10 flex items-center justify-center mx-auto mb-3">
            <MessageSquare size={24} className="text-primary" />
          </div>
          {tab === 'sent' ? (
            <>
              <p className="text-body font-semibold text-sm mb-1">No inquiries sent yet</p>
              <p className="text-secondary text-xs mb-4">Contact an owner on any listing to start a conversation.</p>
              <button onClick={() => navigate('/listings')} className="text-primary text-xs font-semibold">Browse listings →</button>
            </>
          ) : (
            <>
              <p className="text-body font-semibold text-sm mb-1">No inquiries received yet</p>
              <p className="text-secondary text-xs">When buyers contact you about your listings, they'll appear here.</p>
            </>
          )}
        </div>
      ) : (
        <div className="border border-border rounded-lg overflow-hidden bg-white">
          <table className="w-full">
            <thead>
              <tr className="border-b border-border bg-surface2">
                <th className="text-left px-4 py-2.5 text-xs font-medium text-secondary">Property</th>
                <th className="text-left px-4 py-2.5 text-xs font-medium text-secondary">Message</th>
                {tab === 'received' && <th className="text-left px-4 py-2.5 text-xs font-medium text-secondary">Contact</th>}
                <th className="text-left px-4 py-2.5 text-xs font-medium text-secondary">Status</th>
                <th className="text-left px-4 py-2.5 text-xs font-medium text-secondary">Date</th>
                {tab === 'received' && <th className="px-4 py-2.5" />}
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {tab === 'sent' ? sent.map(inq => (
                <tr key={inq.id}
                  onClick={() => inq.property_id && navigate(`/property/${inq.property_id}`)}
                  className="hover:bg-surface2/50 transition-colors cursor-pointer">
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2.5">
                      <div className="w-8 h-8 rounded-md overflow-hidden bg-surface2 shrink-0">
                        {inq.property?.images?.[0]
                          ? <img src={inq.property.images[0]} className="w-full h-full object-cover" alt="" />
                          : <Building2 size={14} className="m-auto mt-1.5 text-muted" />}
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-body truncate max-w-[160px]">{inq.property?.title ?? 'Unknown'}</p>
                        {inq.property?.city && <p className="text-xs text-muted">{inq.property.city}</p>}
                      </div>
                    </div>
                  </td>
                  <td className="px-4 py-3 text-xs text-secondary max-w-[200px]">
                    <p className="truncate">{inq.message}</p>
                  </td>
                  <td className="px-4 py-3"><StatusBadge status={(inq as any).status ?? 'pending'} /></td>
                  <td className="px-4 py-3 text-xs text-muted whitespace-nowrap">
                    {new Date(inq.created_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}
                  </td>
                </tr>
              )) : received.map(inq => (
                <tr key={inq.id}
                  onClick={() => inq.property_id && navigate(`/property/${inq.property_id}`)}
                  className="hover:bg-surface2/50 transition-colors cursor-pointer">
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2.5">
                      <div className="w-8 h-8 rounded-md overflow-hidden bg-surface2 shrink-0">
                        {inq.property?.images?.[0]
                          ? <img src={inq.property.images[0]} className="w-full h-full object-cover" alt="" />
                          : <Building2 size={14} className="m-auto mt-1.5 text-muted" />}
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-body truncate max-w-[160px]">{inq.property?.title ?? 'Unknown'}</p>
                        {inq.property?.city && <p className="text-xs text-muted">{inq.property.city}</p>}
                      </div>
                    </div>
                  </td>
                  <td className="px-4 py-3 text-xs text-secondary max-w-[180px]">
                    <p className="truncate">{inq.message}</p>
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-1.5">
                      <User size={11} className="text-muted shrink-0" />
                      <span className="text-xs font-medium text-secondary truncate max-w-[100px]">{inq.name ?? '—'}</span>
                      {inq.phone && <span className="text-xs text-muted">· {inq.phone}</span>}
                    </div>
                  </td>
                  <td className="px-4 py-3"><StatusBadge status={inq.status} /></td>
                  <td className="px-4 py-3 text-xs text-muted whitespace-nowrap">
                    {new Date(inq.created_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}
                  </td>
                  <td className="px-4 py-3" onClick={e => e.stopPropagation()}>
                    {inq.phone && (
                      <a
                        href={`tel:${inq.phone}`}
                        onClick={e => handlePhoneClick(e, inq.id)}
                        className="flex items-center gap-1.5 bg-green-500 hover:bg-green-600 text-white text-xs font-semibold px-3 py-1.5 rounded-lg transition-colors whitespace-nowrap"
                      >
                        <Phone size={12} /> Call
                      </a>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
