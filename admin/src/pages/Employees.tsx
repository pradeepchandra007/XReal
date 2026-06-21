import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { Plus, Pencil, Trash2, Search, X, Star, Phone, Mail } from 'lucide-react'

const EMPTY = {
  name: '', email: '', phone: '', bio: '',
  license_number: '', experience_years: '', specializations: '',
  rating: '', review_count: '', avatar: '', active: true,
}

export default function Agents() {
  const [rows, setRows] = useState<any[]>([])
  const [search, setSearch] = useState('')
  const [loading, setLoading] = useState(true)
  const [modal, setModal] = useState<'add' | 'edit' | null>(null)
  const [form, setForm] = useState<any>(EMPTY)
  const [saving, setSaving] = useState(false)

  async function load() {
    setLoading(true)
    const { data } = await supabase
      .from('agents')
      .select('*')
      .order('name')
    setRows(data ?? [])
    setLoading(false)
  }

  useEffect(() => { load() }, [])

  const filtered = rows.filter(r =>
    r.name.toLowerCase().includes(search.toLowerCase()) ||
    (r.email ?? '').toLowerCase().includes(search.toLowerCase())
  )

  function openAdd() { setForm(EMPTY); setModal('add') }
  function openEdit(row: any) { setForm({ ...row, specializations: (row.specializations ?? []).join(', ') }); setModal('edit') }

  async function save() {
    setSaving(true)
    const payload = {
      ...form,
      experience_years: Number(form.experience_years) || 0,
      rating: Number(form.rating) || null,
      review_count: Number(form.review_count) || 0,
      specializations: form.specializations
        ? form.specializations.split(',').map((s: string) => s.trim()).filter(Boolean)
        : [],
    }
    if (modal === 'add') {
      await supabase.from('agents').insert(payload)
    } else {
      await supabase.from('agents').update(payload).eq('id', form.id)
    }
    setSaving(false)
    setModal(null)
    load()
  }

  async function del(id: string) {
    if (!confirm('Delete this agent?')) return
    await supabase.from('agents').delete().eq('id', id)
    load()
  }

  return (
    <div className="p-8">
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Agents</h1>
          <p className="text-gray-500 mt-1">{rows.length} registered agents</p>
        </div>
        <button onClick={openAdd} className="flex items-center gap-2 bg-[#3ECF8E] text-white px-4 py-2 rounded-md text-sm font-medium hover:bg-[#2db97d] transition-colors">
          <Plus size={16} /> Add Agent
        </button>
      </div>

      <div className="relative mb-5">
        <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
        <input
          className="w-full pl-9 pr-4 py-2.5 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-primary/30"
          placeholder="Search by name or email…"
          value={search}
          onChange={e => setSearch(e.target.value)}
        />
      </div>

      <div className="grid grid-cols-3 gap-5">
        {loading ? (
          <div className="col-span-3 py-20 text-center text-gray-400">Loading…</div>
        ) : filtered.length === 0 ? (
          <div className="col-span-3 py-20 text-center text-gray-400">No agents found</div>
        ) : filtered.map(a => (
          <div key={a.id} className="bg-white rounded-2xl shadow-sm border border-gray-100 p-5 hover:shadow-md transition-shadow">
            <div className="flex items-start justify-between mb-4">
              <div className="flex items-center gap-3">
                {a.avatar ? (
                  <img src={a.avatar} alt={a.name} className="w-12 h-12 rounded-full object-cover" />
                ) : (
                  <div className="w-12 h-12 rounded-full bg-primary/10 flex items-center justify-center">
                    <span className="text-primary font-bold text-lg">{a.name[0]}</span>
                  </div>
                )}
                <div>
                  <p className="font-semibold text-gray-900 text-sm">{a.name}</p>
                  {a.rating && (
                    <div className="flex items-center gap-1 mt-0.5">
                      <Star size={11} className="fill-yellow-400 text-yellow-400" />
                      <span className="text-xs text-gray-500">{a.rating} ({a.review_count ?? 0})</span>
                    </div>
                  )}
                </div>
              </div>
              <div className="flex gap-1">
                <button onClick={() => openEdit(a)} className="p-1.5 rounded-lg hover:bg-gray-100 text-gray-400 hover:text-primary transition-colors"><Pencil size={14} /></button>
                <button onClick={() => del(a.id)} className="p-1.5 rounded-lg hover:bg-red-50 text-gray-400 hover:text-red-600 transition-colors"><Trash2 size={14} /></button>
              </div>
            </div>
            <div className="space-y-1.5 text-xs text-gray-500">
              {a.email && <div className="flex items-center gap-2"><Mail size={12} />{a.email}</div>}
              {a.phone && <div className="flex items-center gap-2"><Phone size={12} />{a.phone}</div>}
              {a.experience_years > 0 && <div>{a.experience_years} yrs experience</div>}
              {a.license_number && <div>License: {a.license_number}</div>}
            </div>
            {a.specializations?.length > 0 && (
              <div className="flex flex-wrap gap-1.5 mt-3">
                {a.specializations.slice(0, 3).map((s: string) => (
                  <span key={s} className="px-2 py-0.5 bg-blue-50 text-blue-700 text-xs rounded-full">{s}</span>
                ))}
              </div>
            )}
            <div className="mt-3">
              <span className={`px-2 py-0.5 text-xs rounded-full font-semibold ${a.active ? 'bg-green-50 text-green-700' : 'bg-gray-100 text-gray-500'}`}>
                {a.active ? 'Active' : 'Inactive'}
              </span>
            </div>
          </div>
        ))}
      </div>

      {modal && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl w-full max-w-xl max-h-[90vh] overflow-y-auto shadow-2xl">
            <div className="flex items-center justify-between px-6 py-4 border-b border-gray-100">
              <h2 className="font-bold text-lg text-gray-900">{modal === 'add' ? 'Add Agent' : 'Edit Agent'}</h2>
              <button onClick={() => setModal(null)} className="p-2 hover:bg-gray-100 rounded-lg"><X size={18} /></button>
            </div>
            <div className="p-6 grid grid-cols-2 gap-4">
              <div className="col-span-2"><AF label="Full Name" value={form.name} onChange={v => setForm((f:any)=>({...f,name:v}))} /></div>
              <AF label="Email" value={form.email} onChange={v => setForm((f:any)=>({...f,email:v}))} type="email" />
              <AF label="Phone" value={form.phone} onChange={v => setForm((f:any)=>({...f,phone:v}))} />
              <div className="col-span-2"><AF label="Bio" value={form.bio} onChange={v => setForm((f:any)=>({...f,bio:v}))} textarea /></div>
              <AF label="License Number" value={form.license_number} onChange={v => setForm((f:any)=>({...f,license_number:v}))} />
              <AF label="Years of Experience" value={form.experience_years} onChange={v => setForm((f:any)=>({...f,experience_years:v}))} type="number" />
              <AF label="Rating (0–5)" value={form.rating} onChange={v => setForm((f:any)=>({...f,rating:v}))} type="number" />
              <AF label="Review Count" value={form.review_count} onChange={v => setForm((f:any)=>({...f,review_count:v}))} type="number" />
              <div className="col-span-2"><AF label="Avatar URL" value={form.avatar} onChange={v => setForm((f:any)=>({...f,avatar:v}))} /></div>
              <div className="col-span-2"><AF label="Specializations (comma-separated)" value={form.specializations} onChange={v => setForm((f:any)=>({...f,specializations:v}))} /></div>
              <div className="col-span-2 flex items-center gap-2">
                <input type="checkbox" id="active" checked={form.active} onChange={e => setForm((f: any) => ({ ...f, active: e.target.checked }))} className="w-4 h-4" />
                <label htmlFor="active" className="text-sm font-medium text-gray-700">Active</label>
              </div>
            </div>
            <div className="px-6 py-4 border-t border-gray-100 flex justify-end gap-3">
              <button onClick={() => setModal(null)} className="px-4 py-2 text-sm font-semibold text-gray-600 hover:bg-gray-100 rounded-xl transition-colors">Cancel</button>
              <button onClick={save} disabled={saving} className="px-4 py-2 text-sm font-medium bg-[#3ECF8E] text-white rounded-md hover:bg-[#2db97d] disabled:opacity-60 transition-colors">
                {saving ? 'Saving…' : 'Save Agent'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

function AF({ label, value, onChange, type = 'text', textarea = false }: {
  label: string; value: any; onChange: (v: string) => void; type?: string; textarea?: boolean
}) {
  const cls = 'w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/30'
  return (
    <div>
      <label className="block text-xs font-semibold text-gray-500 mb-1">{label}</label>
      {textarea ? (
        <textarea rows={3} className={`${cls} resize-none`} value={value ?? ''} onChange={e => onChange(e.target.value)} />
      ) : (
        <input type={type} className={cls} value={value ?? ''} onChange={e => onChange(e.target.value)} />
      )}
    </div>
  )
}
