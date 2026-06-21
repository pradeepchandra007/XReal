import { useNavigate } from 'react-router-dom'
import { Check } from 'lucide-react'

export default function Pricing() {
  const navigate = useNavigate()

  return (
    <div className="max-w-4xl mx-auto px-4 py-16">
      <div className="text-center mb-12">
        <h1 className="text-4xl font-bold text-body mb-3">Simple, transparent pricing</h1>
        <p className="text-secondary text-lg">Your first listing is always free. Pay only when you need more.</p>
      </div>

      <div className="grid md:grid-cols-3 gap-6 mb-16">
        {/* Free */}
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
          <button onClick={() => navigate('/post-listing')}
            className="w-full py-2.5 rounded-xl border border-primary text-primary font-semibold text-sm hover:bg-primary/5 transition-colors">
            Get started
          </button>
        </div>

        {/* Single */}
        <div className="rounded-2xl border border-border p-6 bg-white flex flex-col">
          <div className="mb-4">
            <div className="text-sm font-semibold text-secondary uppercase tracking-wider mb-1">Single</div>
            <div className="text-3xl font-bold text-body">₹199</div>
            <div className="text-secondary text-sm mt-1">per listing</div>
          </div>
          <ul className="space-y-3 flex-1 mb-6">
            {['1 additional listing', 'Photo uploads', 'Buyer inquiries', 'Active until sold/leased', 'Edit & manage anytime'].map(f => (
              <li key={f} className="flex items-center gap-2 text-sm text-body">
                <Check size={15} className="text-primary shrink-0" /> {f}
              </li>
            ))}
          </ul>
          <button onClick={() => navigate('/post-listing')}
            className="w-full py-2.5 rounded-xl border border-primary text-primary font-semibold text-sm hover:bg-primary/5 transition-colors">
            Post a listing
          </button>
        </div>

        {/* Pro */}
        <div className="rounded-2xl border-2 border-primary p-6 bg-primary/5 flex flex-col relative">
          <div className="absolute -top-3 left-1/2 -translate-x-1/2 bg-primary text-white text-xs font-bold px-3 py-1 rounded-full">
            BEST VALUE
          </div>
          <div className="mb-4">
            <div className="text-sm font-semibold text-primary uppercase tracking-wider mb-1">Pro Plan</div>
            <div className="text-3xl font-bold text-body">₹1,200</div>
            <div className="text-secondary text-sm mt-1">10 listings — save ₹790</div>
          </div>
          <ul className="space-y-3 flex-1 mb-6">
            {['10 listing credits', 'Photo uploads', 'Buyer inquiries', 'Active until sold/leased', 'Edit & manage anytime', 'Credits never expire'].map(f => (
              <li key={f} className="flex items-center gap-2 text-sm text-body">
                <Check size={15} className="text-primary shrink-0" /> {f}
              </li>
            ))}
          </ul>
          <button onClick={() => navigate('/post-listing')}
            className="w-full py-2.5 rounded-xl bg-primary text-white font-semibold text-sm hover:bg-primaryDk transition-colors">
            Get Pro Plan
          </button>
        </div>
      </div>

      {/* FAQ */}
      <div className="max-w-2xl mx-auto">
        <h2 className="text-2xl font-bold text-body mb-6 text-center">Frequently asked questions</h2>
        <div className="space-y-5">
          {[
            { q: 'Is the first listing really free?', a: 'Yes. Every new account gets one free property listing with no credit card required.' },
            { q: 'When do I need to pay?', a: 'Payment is only required when you post a second listing or beyond. You can choose to pay ₹199 per listing or buy the Pro Plan for better value.' },
            { q: 'Do Pro Plan credits expire?', a: 'No. Credits are tied to your account and never expire. Use them whenever you need.' },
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
