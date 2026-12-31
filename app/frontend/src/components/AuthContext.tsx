import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { apiFetch, apiPost, clearApiCache } from '../lib/api'
import type { User } from '../lib/types'

interface AuthContextValue {
  user: User | null
  loading: boolean
  login: (username: string, password: string) => Promise<void>
  logout: () => Promise<void>
}

const AuthContext = createContext<AuthContextValue | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let active = true
    apiFetch<User>('/api/auth/me/')
      .then((result) => {
        if (!active) return
        setUser(result.authenticated ? result : null)
      })
      .catch(() => {
        if (active) setUser(null)
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    const onExpired = () => setUser(null)
    window.addEventListener('brauklar:auth-expired', onExpired)
    return () => {
      active = false
      window.removeEventListener('brauklar:auth-expired', onExpired)
    }
  }, [])

  const login = useCallback(async (username: string, password: string) => {
    await clearApiCache()
    const result = await apiPost<User>('/api/auth/login/', { username, password })
    setUser(result.authenticated ? result : null)
  }, [])

  const logout = useCallback(async () => {
    try {
      await apiPost('/api/auth/logout/')
    } catch {
      /* auch offline abmelden */
    }
    await clearApiCache()
    setUser(null)
  }, [])

  const value = useMemo(() => ({ user, loading, login, logout }), [user, loading, login, logout])
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext)
  if (!context) throw new Error('useAuth muss innerhalb von AuthProvider verwendet werden.')
  return context
}
