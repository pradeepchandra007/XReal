import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { MessageSquare, Phone, Mail, Building2, User } from 'lucide-react'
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

function StatusBadge({ status }: { status: string }) {
  if (status === 'answered')
    return <span className="text-[10px] font-bold uppercase tracking-wide px-2 py-0.5 rounded-full bg-green-100 text-green-700">Answered</span>
  if (status === 'closed')
    return <span className="text-[10px] font-bold uppercase tracking-wide px-2 py-0.5 rounded-full bg-gray-100 text-gray-500">Closed</span>
  return <span className="text-[10px] font-bold uppercase tracking-wide px-2 py-0.5 rounded-full bg-orange-100 text-orange-600">Unread</span>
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
      .from('properties')
      .select('id')
      .eq('user_id', user.id)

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
    // Optimistically update UI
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
    <div className="max-w-3xl mx-auto px-4 py-10">
      <h1 className="text-3xl font-bold text-body mb-6">Inquiries</h1>

      {/* Tabs */}
      <div className="flex gap-1 bg-surface2 p-1 rounded-xl mb-6 w-fit">
        <button onClick={() => setTab('sent')}
          className={`px-4 py-1.5 rounded-lg text-sm font-semibold transition-colors ${tab === 'sent' ? 'bg-white text-body shadow-sm' : 'text-secondary hover:text-body'}`}>
          Sent {sent.length > 0 && <span className="ml-1 text-xs text-muted">({sent.length})</span>}
        </button>
        <button onClick={() => setTab('received')}
          className={`px-4 py-1.5 rounded-lg text-sm font-semibold transition-colors ${tab === 'received' ? 'bg-white text-body shadow-sm' : 'text-secondary hover:text-body'}`}>
          Received
          {unreadCount > 0
            ? <span className="ml-1.5 bg-orange-500 text-white text-[10px] font-bold px-1.5 py-0.5 rounded-full">{unreadCount}</span>
            : received.length > 0 && <span className="ml-1 text-xs text-muted">({received.length})</span>}
        </button>
      </div>

      {loading ? (
        <div className="space-y-4">
          {[...Array(3)].map((_, i) => <div key={i} className="bg-white rounded-2xl h-28 animate-pulse border border-border" />)}
        </div>
      ) : list.length === 0 ? (
        <div className="text-center py-20">
          <div className="w-16 h-16 rounded-2xl bg-primary/10 flex items-center justify-center mx-auto mb-4">
            <MessageSquare size={32} className="text-primary" />
          </div>
          {tab === 'sent' ? (
            <>
              <p className="text-body font-semibold mb-1">No inquiries sent yet</p>
              <p className="text-secondary text-sm mb-6">Contact an owner on any listing to start a conversation.</p>
              <button onClick={() => navigate('/listings')} className="text-primary font-semibold">Browse listings →</button>
            </>
          ) : (
            <>
              <p className="text-body font-semibold mb-1">No inquiries received yet</p>
              <p className="text-secondary text-sm">When buyers contact you about your listings, they'll appear here.</p>
            </>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          {tab === 'sent' ? (
            sent.map(inq => (
              <div key={inq.id}
                className="bg-white border border-border rounded-2xl p-5 hover:border-primary/30 hover:shadow-sm transition-all cursor-pointer"
                onClick={() => inq.property_id && navigate(`/property/${inq.property_id}`)}>
                <div className="flex items-start gap-4">
                  <div className="w-16 h-16 rounded-xl overflow-hidden shrink-0 bg-surface2">
                    {inq.property?.images?.[0]
                      ? <img src={inq.property.images[0]} className="w-full h-full object-cover" alt="" />
                      : <Building2 size={24} className="m-auto mt-4 text-muted" />}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 mb-1 flex-wrap">
                      <span className="text-body font-semibold text-sm truncate">{inq.property?.title ?? 'Unknown property'}</span>
                      <span className={`flex items-center gap-1 text-xs px-2 py-0.5 rounded-full ${inq.type === 'call' ? 'bg-primary/10 text-primaryDk' : 'bg-surface2 text-secondary'}`}>
                        {inq.type === 'call' ? <><Phone size={10} /> Call</> : <><Mail size={10} /> Message</>}
                      </span>
                      <StatusBadge status={(inq as any).status ?? 'pending'} />
                    </div>
                    {inq.property?.city && <p className="text-muted text-xs mb-2">{inq.property.city}</p>}
                    <p className="text-secondary text-sm line-clamp-2">{inq.message}</p>
                  </div>
                  <p className="text-muted text-xs shrink-0">{new Date(inq.created_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}</p>
                </div>
              </div>
            ))
          ) : (
            received.map(inq => (
              <div key={inq.id}
                className={`bg-white border rounded-2xl p-5 hover:border-primary/30 hover:shadow-sm transition-all cursor-pointer ${inq.status === 'pending' ? 'border-orange-200' : 'border-border'}`}
                onClick={() => inq.property_id && navigate(`/property/${inq.property_id}`)}>
                <div className="flex items-start gap-4">
                  <div className="w-16 h-16 rounded-xl overflow-hidden shrink-0 bg-surface2">
                    {inq.property?.images?.[0]
                      ? <img src={inq.property.images[0]} className="w-full h-full object-cover" alt="" />
                      : <Building2 size={24} className="m-auto mt-4 text-muted" />}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 mb-1 flex-wrap">
                      <span className="text-body font-semibold text-sm truncate">{inq.property?.title ?? 'Unknown property'}</span>
                      <span className={`flex items-center gap-1 text-xs px-2 py-0.5 rounded-full ${inq.type === 'call' ? 'bg-primary/10 text-primaryDk' : 'bg-surface2 text-secondary'}`}>
                        {inq.type === 'call' ? <><Phone size={10} /> Call</> : <><Mail size={10} /> Message</>}
                      </span>
                      <StatusBadge status={inq.status} />
                    </div>
                    <div className="flex items-center gap-1 mb-1 flex-wrap">
                      <User size={11} className="text-muted" />
                      <span className="text-xs text-secondary font-medium">{inq.name}</span>
                      {inq.phone && <><span className="text-muted text-xs">·</span><span className="text-xs text-secondary">{inq.phone}</span></>}
                      {inq.email && <><span className="text-muted text-xs">·</span><a href={`mailto:${inq.email}`} onClick={e => e.stopPropagation()} className="text-xs text-primary hover:underline">{inq.email}</a></>}
                    </div>
                    <p className="text-secondary text-sm line-clamp-2">{inq.message}</p>
                  </div>
                  <div className="flex flex-col items-end gap-2 shrink-0">
                    <p className="text-muted text-xs">{new Date(inq.created_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}</p>
                    {inq.phone && (
                      <a
                        href={`tel:${inq.phone}`}
                        onClick={e => handlePhoneClick(e, inq.id)}
                        className="flex items-center gap-2 bg-green-500 hover:bg-green-600 text-white text-sm font-semibold px-4 py-2 rounded-xl transition-colors"
                      >
                        <Phone size={15} /> Call
                      </a>
                    )}
                  </div>
                </div>
              </div>
            ))
          )}
        </div>
      )}
    </div>
  )
}
