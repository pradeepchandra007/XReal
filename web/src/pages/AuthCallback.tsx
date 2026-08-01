import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { supabase } from '../lib/supabase'

export default function AuthCallback() {
  const navigate = useNavigate()
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let done = false

    // Hard timeout so this page can never hang forever
    const timeout = setTimeout(() => {
      if (!done) {
        console.error('[AuthCallback] Timed out waiting for session.', {
          hash: window.location.hash ? '(present)' : '(missing)',
        })
        setError('Sign-in is taking longer than expected.')
      }
    }, 8000)

    // Listen for the SIGNED_IN event fired once Supabase finishes parsing the URL hash
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      console.log('[AuthCallback] onAuthStateChange', event, !!session)
      if (session && !done) {
        done = true
        clearTimeout(timeout)
        navigate('/', { replace: true })
      }
    })

    // Also check directly in case the session was already established before we mounted
    supabase.auth.getSession().then(({ data, error: err }) => {
      if (err) console.error('[AuthCallback] getSession error', err)
      if (data.session && !done) {
        done = true
        clearTimeout(timeout)
        navigate('/', { replace: true })
      }
    })

    return () => {
      clearTimeout(timeout)
      subscription.unsubscribe()
    }
  }, [])

  if (error) {
    return (
      <div className="min-h-screen bg-bg flex items-center justify-center px-4">
        <div className="text-center max-w-sm">
          <p className="text-body font-semibold mb-2">{error}</p>
          <p className="text-secondary text-sm mb-6">This can happen if the redirect URL isn't allow-listed in Supabase, or if third-party cookies are blocked.</p>
          <button
            onClick={() => navigate('/auth', { replace: true })}
            className="bg-primary hover:bg-primaryDk text-white px-5 py-2.5 rounded-xl font-semibold text-sm transition-colors"
          >
            Back to sign in
          </button>
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-bg flex items-center justify-center">
      <div className="text-center">
        <div className="w-10 h-10 border-2 border-primary border-t-transparent rounded-full animate-spin mx-auto mb-4" />
        <p className="text-secondary text-sm">Signing you in…</p>
      </div>
    </div>
  )
}
