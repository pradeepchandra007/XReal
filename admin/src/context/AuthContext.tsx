import { createContext, useContext, useEffect, useState, ReactNode } from 'react'
import { supabase } from '../lib/supabase'

type Role = 'admin' | 'employee' | 'agent' | null

interface AuthCtx {
  session: any
  role: Role
  loading: boolean
}

const AuthContext = createContext<AuthCtx>({ session: null, role: null, loading: true })

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<any>(undefined)
  const [role, setRole] = useState<Role>(null)

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session)
      setRole((data.session?.user?.user_metadata?.role as Role) ?? 'admin')
    })
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_e, s) => {
      setSession(s)
      setRole((s?.user?.user_metadata?.role as Role) ?? 'admin')
    })
    return () => subscription.unsubscribe()
  }, [])

  return (
    <AuthContext.Provider value={{ session, role, loading: session === undefined }}>
      {children}
    </AuthContext.Provider>
  )
}

export const useAuth = () => useContext(AuthContext)
