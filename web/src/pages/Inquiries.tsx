import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { MessageSquare, Building2 } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../context/AuthContext'
import type { Inquiry } from '../types'

interface SentInquiry extends Inquiry {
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
  const [sent, setSent] = useState<SentInquiry[]>([])
  const [loading, setLoading] = useState(true)

  const fetchSent = async () => {
    if (!user) { setLoading(false); return }
    setLoading(true)

    const { data } = await supabase
      .from('inquiries')
      .select('*, property:properties(title, city, images)')
      .eq('user_id', user.id)
      .order('created_at', { ascending: false })

    setSent((data ?? []) as SentInquiry[])
    setLoading(false)
  }

  useEffect(() => { fetchSent() }, [user])

  if (!user) {
    return (
      <div className="max-w-2xl mx-auto px-4 py-24 text-center">
        <div className="w-16 h-16 rounded-2xl bg-primary/10 flex items-center justify-center mx-auto mb-4">
          <MessageSquare size={32} className="text-primary" />
        </div>
        <h2 className="text-xl font-bold text-body mb-2">Track your inquiries</h2>
        <p className="text-secondary mb-6">Sign in to see the messages you've sent.</p>
        <button onClick={() => navigate('/auth')} className="bg-primary hover:bg-primaryDk text-white px-6 py-2.5 rounded-xl font-semibold transition-colors">Sign In</button>
      </div>
    )
  }

  return (
    <div className="max-w-4xl mx-auto px-4 py-10">
      <div className="mb-5">
        <h1 className="text-xl font-bold text-body">Inquiries</h1>
        <p className="text-secondary text-sm mt-1">
          {sent.length > 0
            ? `${sent.length} inquir${sent.length === 1 ? 'y' : 'ies'} you've sent`
            : "Messages you've sent to property owners"}
        </p>
      </div>

      {loading ? (
        <div className="border border-border rounded-lg overflow-hidden">
          {[...Array(3)].map((_, i) => <div key={i} className="h-14 animate-pulse bg-surface2 border-b border-border last:border-0" />)}
        </div>
      ) : sent.length === 0 ? (
        <div className="border border-border rounded-lg bg-white text-center py-20">
          <div className="w-12 h-12 rounded-xl bg-primary/10 flex items-center justify-center mx-auto mb-3">
            <MessageSquare size={24} className="text-primary" />
          </div>
          <p className="text-body font-semibold text-sm mb-1">No inquiries sent yet</p>
          <p className="text-secondary text-xs mb-4">Contact an owner on any listing to start a conversation.</p>
          <button onClick={() => navigate('/listings')} className="text-primary text-xs font-semibold">Browse listings →</button>
        </div>
      ) : (
        <div className="border border-border rounded-lg overflow-hidden bg-white">
          <table className="w-full">
            <thead>
              <tr className="border-b border-border bg-surface2">
                <th className="text-left px-4 py-2.5 text-xs font-medium text-secondary">Property</th>
                <th className="text-left px-4 py-2.5 text-xs font-medium text-secondary">Message</th>
                <th className="text-left px-4 py-2.5 text-xs font-medium text-secondary">Status</th>
                <th className="text-left px-4 py-2.5 text-xs font-medium text-secondary">Date</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {sent.map(inq => (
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
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
