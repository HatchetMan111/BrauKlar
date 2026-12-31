import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { listOutbox, removeOutbox, syncOutbox, type OutboxItem } from '../lib/offline'
import { useToast } from './Toast'

interface OutboxContextValue {
  items: OutboxItem[]
  pending: number
  failed: number
  syncing: boolean
  refresh: () => Promise<void>
  syncNow: () => Promise<void>
  removeItem: (id: number) => Promise<void>
}

const OutboxContext = createContext<OutboxContextValue | null>(null)

export function OutboxProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<OutboxItem[]>([])
  const [syncing, setSyncing] = useState(false)
  const { show } = useToast()
  const initialSyncDone = useRef(false)

  const refresh = useCallback(async () => {
    setItems(await listOutbox())
  }, [])

  const syncNow = useCallback(async () => {
    if (syncing) return
    setSyncing(true)
    try {
      const result = await syncOutbox()
      await refresh()
      if (result.synced > 0 && result.failed === 0) {
        show(`${result.synced} offline gespeicherte ${result.synced === 1 ? 'Eintrag wurde' : 'Einträge wurden'} synchronisiert.`)
      } else if (result.synced > 0 && result.failed > 0) {
        show(
          `${result.synced} Eintrag/Einträge synchronisiert, ${result.failed} konnten nicht übernommen werden – bitte prüfen.`,
          'warn',
        )
      } else if (result.failed > 0) {
        show('Offline-Einträge konnten nicht übernommen werden – bitte Einträge prüfen.', 'warn')
      }
    } finally {
      setSyncing(false)
    }
  }, [refresh, show, syncing])

  useEffect(() => {
    void refresh()
    const onChanged = () => void refresh()
    const onOnline = () => {
      void refresh().then(() => {
        void syncNow()
      })
    }
    window.addEventListener('brauklar:outbox-changed', onChanged)
    window.addEventListener('online', onOnline)
    return () => {
      window.removeEventListener('brauklar:outbox-changed', onChanged)
      window.removeEventListener('online', onOnline)
    }
  }, [refresh, syncNow])

  useEffect(() => {
    if (initialSyncDone.current) return
    initialSyncDone.current = true
    if (navigator.onLine) void syncNow()
  }, [syncNow])

  const removeItem = useCallback(
    async (id: number) => {
      await removeOutbox(id)
      await refresh()
    },
    [refresh],
  )

  const value = useMemo(
    () => ({
      items,
      pending: items.filter((item) => !item.error).length,
      failed: items.filter((item) => item.error).length,
      syncing,
      refresh,
      syncNow,
      removeItem,
    }),
    [items, syncing, refresh, syncNow, removeItem],
  )

  return <OutboxContext.Provider value={value}>{children}</OutboxContext.Provider>
}

export function useOutbox(): OutboxContextValue {
  const context = useContext(OutboxContext)
  if (!context) throw new Error('useOutbox muss innerhalb von OutboxProvider verwendet werden.')
  return context
}
