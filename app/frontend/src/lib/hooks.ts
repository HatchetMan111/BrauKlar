import { useCallback, useEffect, useRef, useState } from 'react'
import { apiGet, errorMessage } from './api'

export interface ApiState<T> {
  data: T | null
  loading: boolean
  error: string | null
  reload: () => void
  setData: (data: T | null) => void
}

/** Lädt eine GET-Ressource; bei Offline beantwortet der Service Worker sie aus dem Cache. */
export function useApi<T>(path: string | null): ApiState<T> {
  const [data, setData] = useState<T | null>(null)
  const [loading, setLoading] = useState<boolean>(Boolean(path))
  const [error, setError] = useState<string | null>(null)
  const [tick, setTick] = useState(0)
  const requestId = useRef(0)

  const reload = useCallback(() => setTick((value) => value + 1), [])

  useEffect(() => {
    if (!path) {
      setLoading(false)
      return
    }
    const current = ++requestId.current
    setLoading(true)
    setError(null)
    apiGet<T>(path)
      .then((result) => {
        if (current === requestId.current) setData(result)
      })
      .catch((err) => {
        if (current === requestId.current) setError(errorMessage(err))
      })
      .finally(() => {
        if (current === requestId.current) setLoading(false)
      })
  }, [path, tick])

  return { data, loading, error, reload, setData }
}

export interface NetworkState {
  online: boolean
  browserOnline: boolean
  serverDown: boolean
}

export function useNetworkState(): NetworkState {
  const [browserOnline, setBrowserOnline] = useState(navigator.onLine)
  const [serverDown, setServerDown] = useState(false)

  useEffect(() => {
    const onOnline = () => {
      setBrowserOnline(true)
      setServerDown(false)
    }
    const onOffline = () => setBrowserOnline(false)
    const onNetError = () => setServerDown(true)
    const onNetOk = () => setServerDown(false)
    window.addEventListener('online', onOnline)
    window.addEventListener('offline', onOffline)
    window.addEventListener('brauklar:net-error', onNetError)
    window.addEventListener('brauklar:net-ok', onNetOk)
    return () => {
      window.removeEventListener('online', onOnline)
      window.removeEventListener('offline', onOffline)
      window.removeEventListener('brauklar:net-error', onNetError)
      window.removeEventListener('brauklar:net-ok', onNetOk)
    }
  }, [])

  return { online: browserOnline && !serverDown, browserOnline, serverDown }
}

export function useDebounced<T>(value: T, delay = 250): T {
  const [debounced, setDebounced] = useState(value)
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delay)
    return () => clearTimeout(timer)
  }, [value, delay])
  return debounced
}
