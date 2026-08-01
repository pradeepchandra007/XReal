import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Check } from 'lucide-react'
import { supabase } from '../lib/supabase'

interface Plan {
  id: string
  name: string
  description: string
  price_paise: number
  listing_credits: number
  badge: string | null
  active: boolean
  sort_order: number
}

const PLAN_FEATURES: Record<string, string[]> = {
  single: ['1 additional listing', 'Photo uploads', 'Buyer inquiries', 'Active until sold/leased', 'Edit & manage anytime'],
  pro:    ['10 listing credits', 'Photo uploads', 'Buyer inquiries', 'Active until sold/leased', 'Edit & manage anytime', 'Credits never expire'],
}

const DEFAULT_FEATURES = ['Photo uploads', 'Buyer inquiries', 'Active until sold/leased', 'Edit & manage anytime']

export default function Pricing() {
  const navigate = useNavigate()
  const [plans, setPlans] = useState<Plan[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    supabase.from('plans').select('*').eq('active', true).order('sort_order')
      .then(({ data }) => { setPlans(data ?? []); setLoading(false) })
  }, [])

  return (
    <div className="max-w-4xl mx-auto px-4 py-16">
      <div className="text-center mb-12">
        <h1 className="text-4xl font-bold text-body mb-3">Simple, transparent pricing</h1>
        <p className="text-secondary text-lg">Your first listing is always free. Pay only when you need more.</p>
      </div>

      <div className={`grid gap-6 mb-16 ${plans.length <= 2 ? 'md:grid-cols-3' : `md:grid-cols-${Math.min(plans.length + 1, 4)}`}`}>
        {/* Free tier — always shown */}
        <div className="rounded-2xl border border-border p-6 bg-white flex flex-col">
          <div className="mb-4">
            <div className="text-sm font-semibold text-secondary uppercase tracking-wider mb-1">Starter</div>
            <div className="text-3xl font-bold text-body">Free</div>
            <div className="text-secondary text-sm mt-1">1 listing, forever</div>
          </div>
          <ul className="space-y-3 flex-1 mb-6">
            {['1 property listing', 'Photo uploads', 'Buyer inquiries', 'Active until sold/leased'].map(f => (
              <li key={f} className="flex items-center gap-2 text-sm text-body">
                <Check size={15} className="text-primary shrink-0" /> {f}
              </li>
            ))}
          </ul>
          {/* TODO: restore post listing — temporarily disabled
          <button onClick={() => navigate('/post-listing')}
            className="w-full py-2.5 rounded-xl border border-primary text-primary font-semibold text-sm hover:bg-primary/5 transition-colors">
            Get started
          </button>
          */}
        </div>

        {/* Dynamic plans from DB */}
        {loading ? (
          [...Array(2)].map((_, i) => (
            <div key={i} className="rounded-2xl border border-border p-6 bg-white flex flex-col animate-pulse">
              <div className="h-4 w-16 bg-gray-100 rounded mb-3" />
              <div className="h-8 w-24 bg-gray-100 rounded mb-2" />
              <div className="h-3 w-32 bg-gray-100 rounded mb-6" />
              <div className="flex-1 space-y-3">
                {[...Array(4)].map((_, j) => <div key={j} className="h-3 bg-gray-100 rounded" />)}
              </div>
            </div>
          ))
        ) : plans.map(plan => {
          const isFeatured = !!plan.badge
          const features = PLAN_FEATURES[plan.id] ?? [
            `${plan.listing_credits} listing credit${plan.listing_credits > 1 ? 's' : ''}`,
            ...DEFAULT_FEATURES,
          ]
          return (
            <div key={plan.id}
              className={`rounded-2xl p-6 flex flex-col relative ${isFeatured ? 'border-2 border-primary bg-primary/5' : 'border border-border bg-white'}`}>
              {plan.badge && (
                <div className="absolute -top-3 left-1/2 -translate-x-1/2 bg-primary text-white text-xs font-bold px-3 py-1 rounded-full">
                  {plan.badge}
                </div>
              )}
              <div className="mb-4">
                <div className={`text-sm font-semibold uppercase tracking-wider mb-1 ${isFeatured ? 'text-primary' : 'text-secondary'}`}>
                  {plan.name}
                </div>
                <div className="text-3xl font-bold text-body">
                  ₹{(plan.price_paise / 100).toLocaleString('en-IN')}
                </div>
                <div className="text-secondary text-sm mt-1">{plan.description}</div>
              </div>
              <ul className="space-y-3 flex-1 mb-6">
                {features.map((f: string) => (
                  <li key={f} className="flex items-center gap-2 text-sm text-body">
                    <Check size={15} className="text-primary shrink-0" /> {f}
                  </li>
                ))}
              </ul>
              {/* TODO: restore post listing — temporarily disabled
              <button onClick={() => navigate('/post-listing')}
                className={`w-full py-2.5 rounded-xl font-semibold text-sm transition-colors ${isFeatured ? 'bg-primary text-white hover:bg-primaryDk' : 'border border-primary text-primary hover:bg-primary/5'}`}>
                {plan.listing_credits > 1 ? `Get ${plan.name}` : 'Post a listing'}
              </button>
              */}
            </div>
          )
        })}
      </div>

      {/* FAQ */}
      <div className="max-w-2xl mx-auto">
        <h2 className="text-2xl font-bold text-body mb-6 text-center">Frequently asked questions</h2>
        <div className="space-y-5">
          {[
            { q: 'Is the first listing really free?', a: 'Yes. Every new account gets one free property listing with no credit card required.' },
            { q: 'When do I need to pay?', a: 'Payment is only required when you post a second listing or beyond. You can choose a plan that suits you.' },
            { q: 'Do credits expire?', a: 'No. Credits are tied to your account and never expire. Use them whenever you need.' },
            { q: 'What payment methods are accepted?', a: 'We accept all major credit/debit cards, UPI, and net banking via Razorpay — a trusted Indian payment gateway.' },
            { q: 'Can I get a refund?', a: 'Please see our Refund Policy for details on refund eligibility.' },
          ].map(({ q, a }) => (
            <div key={q} className="border border-border rounded-xl p-5 bg-white">
              <div className="font-semibold text-body mb-1">{q}</div>
              <div className="text-secondary text-sm">{a}</div>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
