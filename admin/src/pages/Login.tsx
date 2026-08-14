import { useState } from 'react'
import { supabase } from '../lib/supabase'

export default function Login() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault()
    setLoading(true)
    setError('')
    const { error } = await supabase.auth.signInWithPassword({ email, password })
    if (error) setError(error.message)
    setLoading(false)
  }

  return (
    <div className="min-h-screen bg-white flex" style={{ fontFamily: "'Inter', system-ui, sans-serif" }}>
      {/* Left panel */}
      <div className="w-[360px] flex-shrink-0 bg-gray-50 border-r border-gray-200 flex flex-col p-8">
        <div className="flex items-center gap-2 mb-auto">
          <div className="w-7 h-7 rounded-md bg-[#3ECF8E] flex items-center justify-center">
            <span className="text-white font-black text-[10px]">SN</span>
          </div>
          <span className="text-gray-900 text-sm font-semibold">Sonthillu</span>
        </div>
        <div className="py-12">
          <p className="text-gray-400 text-xs uppercase tracking-widest font-semibold mb-4">Admin Portal</p>
          <p className="text-gray-900 text-2xl font-semibold leading-snug mb-3">Manage your<br />real estate platform</p>
          <p className="text-gray-500 text-sm leading-relaxed">Properties, agents, users and inquiries — all in one place.</p>
        </div>
        <p className="text-gray-400 text-xs">© {new Date().getFullYear()} Sonthillu</p>
      </div>

      {/* Right panel */}
      <div className="flex-1 flex items-center justify-center p-8">
        <div className="w-full max-w-[360px]">
          <h1 className="text-xl font-semibold text-gray-900 mb-1">Sign in to Sonthillu</h1>
          <p className="text-sm text-gray-500 mb-7">Enter your admin credentials to continue</p>

          <form onSubmit={handleLogin} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-gray-700 mb-1.5">Email address</label>
              <input
                type="email"
                required
                value={email}
                onChange={e => setEmail(e.target.value)}
                className="w-full border border-gray-300 rounded-md px-3 py-2 text-sm text-gray-900 placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-[#3ECF8E]/40 focus:border-[#3ECF8E] transition-all"
                placeholder="you@example.com"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-700 mb-1.5">Password</label>
              <input
                type="password"
                required
                value={password}
                onChange={e => setPassword(e.target.value)}
                className="w-full border border-gray-300 rounded-md px-3 py-2 text-sm text-gray-900 placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-[#3ECF8E]/40 focus:border-[#3ECF8E] transition-all"
                placeholder="••••••••"
              />
            </div>

            {error && (
              <div className="border border-red-200 bg-red-50 rounded-md px-3 py-2">
                <p className="text-xs text-red-600">{error}</p>
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full bg-[#3ECF8E] text-white py-2 rounded-md text-sm font-medium hover:bg-[#2db97d] disabled:opacity-50 transition-colors mt-1"
            >
              {loading ? 'Signing in…' : 'Sign in'}
            </button>
          </form>
        </div>
      </div>
    </div>
  )
}
