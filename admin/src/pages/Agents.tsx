import { useEffect, useRef, useState } from 'react'
import { supabase, supabaseAdmin } from '../lib/supabase'
import { Search, Mail, Phone, ShieldCheck, X, Plus, Pencil, Eye, EyeOff, Loader2 } from 'lucide-react'

type Employee = {
  id: string
  name: string | null
  email: string | null
  phone: string | null
  avatar: string | null
  created_at: string | null
}

type PanelMode = 'create' | 'edit'

const EMPTY_FORM = { name: '', email: '', phone: '', password: '' }

export default function Employees() {
  const [rows, setRows] = useState<Employee[]>([])
  const [allRows, setAllRows] = useState<Employee[]>([])
  const [search, setSearch] = useState('')
  const [suggestions, setSuggestions] = useState<Employee[]>([])
  const [showSuggestions, setShowSuggestions] = useState(false)
  const [loading, setLoading] = useState(true)

  // Panel state
  const [panel, setPanel] = useState<{ mode: PanelMode; row?: Employee } | null>(null)
  const [form, setForm] = useState(EMPTY_FORM)
  const [showPassword, setShowPassword] = useState(false)
  const [saving, setSaving] = useState(false)
  const [panelError, setPanelError] = useState('')

  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  async function load() {
    setLoading(true)
    const { data, error } = await supabase.rpc('get_employees')
    if (error) console.error('get_employees error:', error)
    const employees = (data ?? []) as Employee[]
    setAllRows(employees)
    setRows(employees)
    setLoading(false)
  }

  useEffect(() => { load() }, [])

  // Search
  function handleSearchChange(value: string) {
    setSearch(value)
    setShowSuggestions(true)
    if (debounceRef.current) clearTimeout(debounceRef.current)
    debounceRef.current = setTimeout(() => {
      const q = value.toLowerCase().trim()
      if (!q) { setSuggestions([]); return }
      setSuggestions(
        allRows.filter(r =>
          (r.name ?? '').toLowerCase().includes(q) ||
          (r.email ?? '').toLowerCase().includes(q) ||
          (r.phone ?? '').toLowerCase().includes(q)
        ).slice(0, 5)
      )
    }, 200)
  }

  function applySearch(q: string) {
    setSearch(q)
    setShowSuggestions(false)
    setSuggestions([])
    const lq = q.toLowerCase().trim()
    setRows(!lq ? allRows : allRows.filter(r =>
      (r.name ?? '').toLowerCase().includes(lq) ||
      (r.email ?? '').toLowerCase().includes(lq) ||
      (r.phone ?? '').toLowerCase().includes(lq)
    ))
  }

  function clearSearch() {
    setSearch('')
    setSuggestions([])
    setShowSuggestions(false)
    setRows(allRows)
  }

  // Panel helpers
  function openCreate() {
    setForm(EMPTY_FORM)
    setPanelError('')
    setShowPassword(false)
    setPanel({ mode: 'create' })
  }

  function openEdit(row: Employee) {
    setForm({ name: row.name ?? '', email: row.email ?? '', phone: row.phone ?? '', password: '' })
    setPanelError('')
    setShowPassword(false)
    setPanel({ mode: 'edit', row })
  }

  function closePanel() {
    setPanel(null)
    setPanelError('')
  }

  const set = (k: keyof typeof EMPTY_FORM, v: string) => setForm(f => ({ ...f, [k]: v }))

  async function save() {
    setPanelError('')
    if (!form.name.trim()) { setPanelError('Name is required'); return }
    if (!form.email.trim()) { setPanelError('Email is required'); return }
    if (panel?.mode === 'create' && !form.password.trim()) { setPanelError('Password is required'); return }

    setSaving(true)
    try {
      if (panel?.mode === 'create') {
        const { data, error } = await supabaseAdmin.auth.admin.createUser({
          email: form.email.trim(),
          password: form.password,
          email_confirm: true,
          user_metadata: {
            name: form.name.trim(),
            role: 'employee',
            phone: form.phone.trim(),
          },
        })
        if (error) { setPanelError(error.message); setSaving(false); return }

        if (data.user) {
          await supabase.from('profiles').upsert({
            id: data.user.id,
            name: form.name.trim(),
            email: form.email.trim(),
            phone: form.phone.trim() || null,
            role: 'employee',
          })
        }
      } else if (panel?.mode === 'edit' && panel.row) {
        const metaUpdate: any = {
          user_metadata: {
            name: form.name.trim(),
            role: 'employee',
            phone: form.phone.trim(),
          },
        }
        if (form.password.trim()) {
          metaUpdate.password = form.password
        }
        const { error: authErr } = await supabaseAdmin.auth.admin.updateUserById(
          panel.row.id,
          metaUpdate
        )
        if (authErr) { setPanelError(authErr.message); setSaving(false); return }

        await supabase.from('profiles').update({
          name: form.name.trim(),
          phone: form.phone.trim() || null,
        }).eq('id', panel.row.id)
      }

      await load()
      closePanel()
    } catch (err: any) {
      setPanelError(err.message ?? 'Something went wrong')
    }
    setSaving(false)
  }

  return (
    <div className="p-8">
      <div className="mb-6 flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Employees</h1>
          <p className="text-gray-500 mt-1">{rows.length} team members</p>
        </div>
        <button
          onClick={openCreate}
          className="flex items-center gap-2 bg-[#3ECF8E] hover:bg-[#2eb97e] text-white px-4 py-2.5 rounded-xl font-semibold text-sm transition-colors shadow-sm"
        >
          <Plus size={16} /> Add Employee
        </button>
      </div>

      {/* Search */}
      <div className="relative mb-5">
        <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 z-10" />
        <input
          className="w-full pl-9 pr-8 py-2.5 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-primary/30"
          placeholder="Search by name, email or phone…"
          value={search}
          onChange={e => handleSearchChange(e.target.value)}
          onFocus={() => search && setShowSuggestions(true)}
          onBlur={() => setTimeout(() => setShowSuggestions(false), 150)}
          onKeyDown={e => e.key === 'Enter' && applySearch(search)}
        />
        {search && (
          <button onClick={clearSearch} className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600">
            <X size={14} />
          </button>
        )}
        {showSuggestions && suggestions.length > 0 && (
          <div className="absolute top-full left-0 right-0 mt-1 bg-white border border-gray-200 rounded-xl shadow-lg z-20 overflow-hidden">
            {suggestions.map(u => (
              <button
                key={u.id}
                onMouseDown={() => applySearch(u.name ?? u.email ?? '')}
                className="w-full flex items-center gap-3 px-4 py-2.5 hover:bg-gray-50 transition-colors text-left"
              >
                <div className="w-8 h-8 rounded-full bg-[#3ECF8E]/10 flex items-center justify-center flex-shrink-0">
                  <span className="text-[#3ECF8E] font-bold text-xs">{(u.name ?? 'E')[0].toUpperCase()}</span>
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium text-gray-900 truncate">{u.name ?? '—'}</p>
                  <div className="flex items-center gap-2 text-xs text-gray-400">
                    {u.email && <span className="flex items-center gap-1"><Mail size={10} />{u.email}</span>}
                    {u.phone && <span className="flex items-center gap-1"><Phone size={10} />{u.phone}</span>}
                  </div>
                </div>
                <div className="flex items-center gap-1">
                  <ShieldCheck size={10} className="text-[#3ECF8E]" />
                  <span className="text-[10px] text-[#3ECF8E] font-semibold">Employee</span>
                </div>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Table */}
      <div className="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden">
        <table className="w-full">
          <thead>
            <tr className="text-xs font-semibold text-gray-400 uppercase tracking-wider bg-gray-50">
              <th className="px-6 py-3 text-left">Employee</th>
              <th className="px-6 py-3 text-left">Email</th>
              <th className="px-6 py-3 text-left">Phone</th>
              <th className="px-6 py-3 text-left">Joined</th>
              <th className="px-6 py-3 text-left"></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-50">
            {loading ? (
              <tr><td colSpan={5} className="px-6 py-10 text-center text-gray-400">Loading…</td></tr>
            ) : rows.length === 0 ? (
              <tr><td colSpan={5} className="px-6 py-10 text-center text-gray-400">No employees found.</td></tr>
            ) : rows.map(u => (
              <tr key={u.id} className="hover:bg-gray-50 transition-colors">
                <td className="px-6 py-4">
                  <div className="flex items-center gap-3">
                    {u.avatar ? (
                      <img src={u.avatar} alt={u.name ?? ''} className="w-9 h-9 rounded-full object-cover" />
                    ) : (
                      <div className="w-9 h-9 rounded-full bg-[#3ECF8E]/10 flex items-center justify-center">
                        <span className="text-[#3ECF8E] font-bold text-sm">{(u.name ?? 'E')[0].toUpperCase()}</span>
                      </div>
                    )}
                    <div>
                      <p className="text-sm font-medium text-gray-900">{u.name ?? '—'}</p>
                      <div className="flex items-center gap-1 mt-0.5">
                        <ShieldCheck size={10} className="text-[#3ECF8E]" />
                        <span className="text-[10px] text-[#3ECF8E] font-semibold">Employee</span>
                      </div>
                    </div>
                  </div>
                </td>
                <td className="px-6 py-4">
                  <div className="flex items-center gap-1.5 text-sm text-gray-500">
                    <Mail size={13} className="text-gray-400" />
                    {u.email ?? '—'}
                  </div>
                </td>
                <td className="px-6 py-4">
                  {u.phone ? (
                    <div className="flex items-center gap-1.5 text-sm text-gray-500">
                      <Phone size={13} className="text-gray-400" />
                      {u.phone}
                    </div>
                  ) : (
                    <span className="text-sm text-gray-300">—</span>
                  )}
                </td>
                <td className="px-6 py-4 text-sm text-gray-400">
                  {u.created_at ? new Date(u.created_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '—'}
                </td>
                <td className="px-6 py-4">
                  <button
                    onClick={() => openEdit(u)}
                    className="flex items-center gap-1.5 text-xs text-gray-400 hover:text-gray-700 bg-gray-100 hover:bg-gray-200 px-3 py-1.5 rounded-lg transition-colors"
                  >
                    <Pencil size={12} /> Edit
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Slide-over panel */}
      {panel && (
        <div className="fixed inset-0 z-40 flex">
          <div className="flex-1 bg-black/30" onClick={closePanel} />
          <div className="w-[420px] bg-white h-full shadow-2xl flex flex-col overflow-hidden">
            {/* Header */}
            <div className="flex items-center justify-between px-6 py-5 border-b border-gray-100">
              <div>
                <h2 className="text-lg font-bold text-gray-900">
                  {panel.mode === 'create' ? 'Add Employee' : 'Edit Employee'}
                </h2>
                <p className="text-xs text-gray-400 mt-0.5">
                  {panel.mode === 'create' ? 'Creates a new employee account' : `Editing ${panel.row?.name ?? panel.row?.email}`}
                </p>
              </div>
              <button onClick={closePanel} className="p-2 hover:bg-gray-100 rounded-lg transition-colors">
                <X size={18} className="text-gray-500" />
              </button>
            </div>

            {/* Form */}
            <div className="flex-1 overflow-y-auto px-6 py-6 space-y-5">
              {panel.mode === 'edit' && panel.row && (
                <div className="flex items-center gap-3 pb-2">
                  <div className="w-14 h-14 rounded-full bg-[#3ECF8E]/10 flex items-center justify-center">
                    <span className="text-[#3ECF8E] font-bold text-xl">{(panel.row.name ?? 'E')[0].toUpperCase()}</span>
                  </div>
                  <div>
                    <p className="text-sm font-semibold text-gray-900">{panel.row.name ?? '—'}</p>
                    <p className="text-xs text-gray-400">{panel.row.email}</p>
                  </div>
                </div>
              )}

              <div>
                <label className="text-xs font-semibold text-gray-500 uppercase tracking-wider block mb-1.5">Full Name *</label>
                <input
                  value={form.name}
                  onChange={e => set('name', e.target.value)}
                  placeholder="e.g. Ravi Kumar"
                  className="w-full px-3 py-2.5 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[#3ECF8E]/30"
                />
              </div>

              <div>
                <label className="text-xs font-semibold text-gray-500 uppercase tracking-wider block mb-1.5">
                  Email *
                  {panel.mode === 'edit' && <span className="text-gray-300 font-normal ml-1">(cannot be changed)</span>}
                </label>
                <input
                  value={form.email}
                  onChange={e => set('email', e.target.value)}
                  placeholder="employee@example.com"
                  type="email"
                  disabled={panel.mode === 'edit'}
                  className="w-full px-3 py-2.5 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[#3ECF8E]/30 disabled:bg-gray-50 disabled:text-gray-400"
                />
              </div>

              <div>
                <label className="text-xs font-semibold text-gray-500 uppercase tracking-wider block mb-1.5">Phone</label>
                <input
                  value={form.phone}
                  onChange={e => set('phone', e.target.value)}
                  placeholder="+91 98765 43210"
                  type="tel"
                  className="w-full px-3 py-2.5 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[#3ECF8E]/30"
                />
              </div>

              <div>
                <label className="text-xs font-semibold text-gray-500 uppercase tracking-wider block mb-1.5">
                  {panel.mode === 'create' ? 'Password *' : 'New Password'}
                  {panel.mode === 'edit' && <span className="text-gray-300 font-normal ml-1">(leave blank to keep current)</span>}
                </label>
                <div className="relative">
                  <input
                    value={form.password}
                    onChange={e => set('password', e.target.value)}
                    placeholder={panel.mode === 'edit' ? 'Enter to change password' : 'Min. 6 characters'}
                    type={showPassword ? 'text' : 'password'}
                    className="w-full px-3 py-2.5 pr-10 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[#3ECF8E]/30"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(v => !v)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
                  >
                    {showPassword ? <EyeOff size={15} /> : <Eye size={15} />}
                  </button>
                </div>
              </div>

              {panelError && (
                <div className="bg-red-50 border border-red-100 text-red-600 text-sm px-4 py-3 rounded-xl">
                  {panelError}
                </div>
              )}
            </div>

            {/* Footer */}
            <div className="px-6 py-4 border-t border-gray-100 flex items-center gap-3">
              <button
                onClick={save}
                disabled={saving}
                className="flex-1 flex items-center justify-center gap-2 bg-[#3ECF8E] hover:bg-[#2eb97e] disabled:opacity-60 text-white py-2.5 rounded-xl font-semibold text-sm transition-colors"
              >
                {saving
                  ? <><Loader2 size={15} className="animate-spin" /> Saving…</>
                  : panel.mode === 'create' ? 'Create Employee' : 'Save Changes'}
              </button>
              <button
                onClick={closePanel}
                className="px-4 py-2.5 border border-gray-200 hover:bg-gray-50 text-gray-600 rounded-xl font-semibold text-sm transition-colors"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
