import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { MessageSquare, Phone, Mail, Building2 } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../context/AuthContext'
import type { Inquiry } from '../types'

const STATUS_STYLES: Record<string, string> = {
  pending: 'bg-yellow-50 text-yellow-600',
  replied: 'bg-primary/10 text-primaryDk',
  closed:  'bg-gray-100 text-secondary',
}

interface InquiryWithProperty extends Inquiry {
  property?: { title: string; city: string; images: string[] }
}

export default function Inquiries() {
  const { user } = useAuth()
  const navigate = useNavigate()
  const [inquiries, setInquiries] = useState<InquiryWithProperty[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    if (!user) { setLoading(false); return }
    supabase
      .from('inquiries')
      .select('*, property:properties(title, city, images)')
      .eq('user_id', user.id)
      .order('created_at', { ascending: false })
      .then(({ data }) => { setInquiries((data ?? []) as InquiryWithProperty[]); setLoading(false) })
  }, [user])

  if (!user) {
    return (
      <div className="max-w-2xl mx-auto px-4 py-24 text-center">
        <div className="w-16 h-16 rounded-2xl bg-primary/10 flex items-center justify-center mx-auto mb-4">
          <MessageSquare size={32} className="text-primary" />
        </div>
        <h2 className="text-xl font-bold text-body mb-2">Track your inquiries</h2>
        <p className="text-secondary mb-6">Sign in to see all the messages you've sent to property owners.</p>
        <button onClick={() => navigate('/auth')} className="bg-primary hover:bg-primaryDk text-white px-6 py-2.5 rounded-xl font-semibold transition-colors">Sign In</button>
      </div>
    )
  }

  return (
    <div className="max-w-3xl mx-auto px-4 py-10">
      <h1 className="text-3xl font-bold text-body mb-2">My Inquiries</h1>
      <p className="text-secondary text-sm mb-8">{inquiries.length} inquiries</p>

      {loading ? (
        <div className="space-y-4">
          {[...Array(3)].map((_, i) => <div key={i} className="bg-white rounded-2xl h-28 animate-pulse border border-border" />)}
        </div>
      ) : inquiries.length === 0 ? (
        <div className="text-center py-20">
          <div className="w-16 h-16 rounded-2xl bg-primary/10 flex items-center justify-center mx-auto mb-4">
            <MessageSquare size={32} className="text-primary" />
          </div>
          <p className="text-body font-semibold mb-1">No inquiries yet</p>
          <p className="text-secondary text-sm mb-6">Contact an owner on any listing to start a conversation.</p>
          <button onClick={() => navigate('/listings')} className="text-primary font-semibold">Browse listings →</button>
        </div>
      ) : (
        <div className="space-y-4">
          {inquiries.map(inq => (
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
                    <span className={`text-xs font-bold px-2 py-0.5 rounded-full ${STATUS_STYLES[inq.status] ?? ''}`}>{inq.status}</span>
                    <span className={`flex items-center gap-1 text-xs px-2 py-0.5 rounded-full ${inq.type === 'call' ? 'bg-primary/10 text-primaryDk' : 'bg-surface2 text-secondary'}`}>
                      {inq.type === 'call' ? <><Phone size={10} /> Call</> : <><Mail size={10} /> Message</>}
                    </span>
                  </div>
                  {inq.property?.city && <p className="text-muted text-xs mb-2">{inq.property.city}</p>}
                  <p className="text-secondary text-sm line-clamp-2">{inq.message}</p>
                </div>
                <p className="text-muted text-xs shrink-0">{new Date(inq.created_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}</p>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
