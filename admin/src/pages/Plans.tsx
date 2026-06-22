import { useEffect, useState } from 'react'
import { supabaseAdmin } from '../lib/supabase'
import { Plus, X, Check, Pencil, ToggleLeft, ToggleRight } from 'lucide-react'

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

const EMPTY: Omit<Plan, 'id'> = {
  name: '', description: '', price_paise: 0, listing_credits: 1,
  badge: '', active: true, sort_order: 99,
}

export default function Plans() {
  const [plans, setPlans] = useState<Plan[]>([])
  const [loading, setLoading] = useState(true)
  const [editing, setEditing] = useState<Plan | null>(null)
  const [creating, setCreating] = useState(false)
  const [draft, setDraft] = useState<any>(EMPTY)
  const [newId, setNewId] = useState('')
  const [saving, setSaving] = useState(false)

  async function load() {
    setLoading(true)
    const { data } = await supabaseAdmin.from('plans').select('*').order('sort_order')
    setPlans(data ?? [])
    setLoading(false)
  }

  useEffect(() => { load() }, [])

  function startCreate() {
    setDraft({ ...EMPTY })
    setNewId('')
    setCreating(true)
    setEditing(null)
  }

  function startEdit(plan: Plan) {
    setDraft({ ...plan })
    setEditing(plan)
    setCreating(false)
  }

  function cancel() { setCreating(false); setEditing(null) }

  async function save() {
    setSaving(true)
    if (creating) {
      const id = newId.trim().toLowerCase().replace(/\s+/g, '_')
      if (!id) { alert('Plan ID is required'); setSaving(false); return }
      const { error } = await supabaseAdmin.from('plans').insert({
        id,
        ...draft,
        badge: draft.badge?.trim() || null,
        price_paise: Number(draft.price_paise),
        listing_credits: Number(draft.listing_credits),
        sort_order: Number(draft.sort_order),
      })
      if (error) { alert(error.message); setSaving(false); return }
    } else if (editing) {
      const { error } = await supabaseAdmin.from('plans').update({
        name: draft.name,
        description: draft.description,
        price_paise: Number(draft.price_paise),
        listing_credits: Number(draft.listing_credits),
        badge: draft.badge?.trim() || null,
        active: draft.active,
        sort_order: Number(draft.sort_order),
      }).eq('id', editing.id)
      if (error) { alert(error.message); setSaving(false); return }
    }
    setSaving(false)
    cancel()
    load()
  }

  async function toggleActive(plan: Plan) {
    await supabaseAdmin.from('plans').update({ active: !plan.active }).eq('id', plan.id)
    load()
  }

  const field = (key: string, value: any) => setDraft((d: any) => ({ ...d, [key]: value }))

  return (
    <div className="p-6 max-w-4xl">
      <div className="flex items-center justify-between mb-6">
        <div>
          <h2 className="text-base font-semibold text-gray-900">Plans</h2>
          <p className="text-sm text-gray-500 mt-0.5">{plans.length} plans · edit prices and add new plans here</p>
        </div>
        <button onClick={startCreate}
          className="flex items-center gap-1.5 px-3 py-1.5 bg-[#3ECF8E] text-white text-xs font-semibold rounded-lg hover:bg-[#35b87d] transition-colors">
          <Plus size={13} /> Add plan
        </button>
      </div>

      {/* Create / Edit form */}
      {(creating || editing) && (
        <div className="mb-5 border border-gray-200 rounded-lg p-5 bg-gray-50">
          <div className="flex items-center justify-between mb-4">
            <p className="text-sm font-semibold text-gray-800">{creating ? 'New plan' : `Edit · ${editing?.id}`}</p>
            <button onClick={cancel} className="w-6 h-6 flex items-center justify-center rounded hover:bg-gray-200 text-gray-400">
              <X size={14} />
            </button>
          </div>
          <div className="grid grid-cols-2 gap-3">
            {creating && (
              <div>
                <label className="text-xs text-gray-500 font-medium mb-1 block">Plan ID (slug, e.g. "enterprise")</label>
                <input value={newId} onChange={e => setNewId(e.target.value)}
                  placeholder="enterprise"
                  className="w-full border border-gray-200 rounded-lg px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#3ECF8E]/20 focus:border-[#3ECF8E]" />
              </div>
            )}
            <div>
              <label className="text-xs text-gray-500 font-medium mb-1 block">Name</label>
              <input value={draft.name} onChange={e => field('name', e.target.value)}
                placeholder="Enterprise Plan"
                className="w-full border border-gray-200 rounded-lg px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#3ECF8E]/20 focus:border-[#3ECF8E]" />
            </div>
            <div>
              <label className="text-xs text-gray-500 font-medium mb-1 block">Description</label>
              <input value={draft.description} onChange={e => field('description', e.target.value)}
                placeholder="50 listings — save ₹5,000"
                className="w-full border border-gray-200 rounded-lg px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#3ECF8E]/20 focus:border-[#3ECF8E]" />
            </div>
            <div>
              <label className="text-xs text-gray-500 font-medium mb-1 block">Price (₹) — enter in rupees</label>
              <input type="number" value={draft.price_paise / 100} onChange={e => field('price_paise', Math.round(Number(e.target.value) * 100))}
                placeholder="999"
                className="w-full border border-gray-200 rounded-lg px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#3ECF8E]/20 focus:border-[#3ECF8E]" />
            </div>
            <div>
              <label className="text-xs text-gray-500 font-medium mb-1 block">Listing credits</label>
              <input type="number" value={draft.listing_credits} onChange={e => field('listing_credits', e.target.value)}
                placeholder="1"
                className="w-full border border-gray-200 rounded-lg px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#3ECF8E]/20 focus:border-[#3ECF8E]" />
            </div>
            <div>
              <label className="text-xs text-gray-500 font-medium mb-1 block">Badge label (optional)</label>
              <input value={draft.badge ?? ''} onChange={e => field('badge', e.target.value)}
                placeholder="BEST VALUE"
                className="w-full border border-gray-200 rounded-lg px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#3ECF8E]/20 focus:border-[#3ECF8E]" />
            </div>
            <div>
              <label className="text-xs text-gray-500 font-medium mb-1 block">Sort order</label>
              <input type="number" value={draft.sort_order} onChange={e => field('sort_order', e.target.value)}
                className="w-full border border-gray-200 rounded-lg px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#3ECF8E]/20 focus:border-[#3ECF8E]" />
            </div>
          </div>
          <div className="flex justify-end gap-2 mt-4">
            <button onClick={cancel} className="px-3 py-1.5 text-xs border border-gray-200 rounded-lg text-gray-500 hover:bg-gray-100">Cancel</button>
            <button onClick={save} disabled={saving}
              className="px-4 py-1.5 text-xs bg-[#3ECF8E] text-white font-semibold rounded-lg hover:bg-[#35b87d] disabled:opacity-50 flex items-center gap-1.5">
              <Check size={12} /> {saving ? 'Saving…' : 'Save'}
            </button>
          </div>
        </div>
      )}

      {/* Table */}
      <div className="border border-gray-200 rounded-lg overflow-hidden bg-white">
        <table className="w-full">
          <thead>
            <tr className="border-b border-gray-100 bg-gray-50">
              <th className="text-left px-4 py-2.5 text-xs font-medium text-gray-500">ID</th>
              <th className="text-left px-4 py-2.5 text-xs font-medium text-gray-500">Name</th>
              <th className="text-left px-4 py-2.5 text-xs font-medium text-gray-500">Price</th>
              <th className="text-left px-4 py-2.5 text-xs font-medium text-gray-500">Credits</th>
              <th className="text-left px-4 py-2.5 text-xs font-medium text-gray-500">Badge</th>
              <th className="text-left px-4 py-2.5 text-xs font-medium text-gray-500">Status</th>
              <th className="px-4 py-2.5" />
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-50">
            {loading ? (
              <tr><td colSpan={7} className="px-4 py-8 text-center text-xs text-gray-400">Loading…</td></tr>
            ) : plans.length === 0 ? (
              <tr><td colSpan={7} className="px-4 py-8 text-center text-xs text-gray-400">No plans yet</td></tr>
            ) : plans.map(plan => (
              <tr key={plan.id} className="hover:bg-gray-50/50 transition-colors">
                <td className="px-4 py-3 text-xs font-mono text-gray-500">{plan.id}</td>
                <td className="px-4 py-3">
                  <p className="text-sm font-medium text-gray-800">{plan.name}</p>
                  <p className="text-xs text-gray-400">{plan.description}</p>
                </td>
                <td className="px-4 py-3 text-sm font-semibold text-gray-800">
                  ₹{(plan.price_paise / 100).toLocaleString('en-IN')}
                </td>
                <td className="px-4 py-3 text-sm text-gray-700">{plan.listing_credits}</td>
                <td className="px-4 py-3">
                  {plan.badge
                    ? <span className="inline-flex px-1.5 py-0.5 rounded text-[10px] font-bold bg-[#3ECF8E]/10 text-[#3ECF8E] border border-[#3ECF8E]/20">{plan.badge}</span>
                    : <span className="text-xs text-gray-300">—</span>}
                </td>
                <td className="px-4 py-3">
                  <button onClick={() => toggleActive(plan)}
                    className={`flex items-center gap-1.5 text-xs font-medium ${plan.active ? 'text-green-600' : 'text-gray-400'}`}>
                    {plan.active ? <ToggleRight size={16} /> : <ToggleLeft size={16} />}
                    {plan.active ? 'Active' : 'Inactive'}
                  </button>
                </td>
                <td className="px-4 py-3">
                  <button onClick={() => startEdit(plan)}
                    className="flex items-center gap-1 text-xs text-gray-400 hover:text-gray-700 transition-colors">
                    <Pencil size={12} /> Edit
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}
