/** Offline-Outbox (IndexedDB, Fallback localStorage): erfasst Messwerte/Notizen ohne Netz. */
import { apiFetch, ApiError } from './api'

export interface OutboxItem {
  id?: number
  endpoint: string
  payload: Record<string, unknown>
  label: string
  created_at: string
  error?: string
}

const DB_NAME = 'brauklar-offline'
const STORE = 'outbox'
const LS_KEY = 'brauklar-outbox'

function hasIndexedDb(): boolean {
  return typeof indexedDB !== 'undefined'
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1)
    request.onupgradeneeded = () => {
      const db = request.result
      if (!db.objectStoreNames.contains(STORE)) {
        db.createObjectStore(STORE, { keyPath: 'id', autoIncrement: true })
      }
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

function notifyChanged(): void {
  window.dispatchEvent(new Event('brauklar:outbox-changed'))
}

function readLocal(): OutboxItem[] {
  try {
    return JSON.parse(localStorage.getItem(LS_KEY) ?? '[]') as OutboxItem[]
  } catch {
    return []
  }
}

function writeLocal(items: OutboxItem[]): void {
  localStorage.setItem(LS_KEY, JSON.stringify(items))
}

export async function listOutbox(): Promise<OutboxItem[]> {
  if (!hasIndexedDb()) return readLocal()
  try {
    const db = await openDb()
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, 'readonly')
      const request = tx.objectStore(STORE).getAll()
      request.onsuccess = () => {
        const items = (request.result as OutboxItem[]).sort((a, b) => a.created_at.localeCompare(b.created_at))
        resolve(items)
      }
      request.onerror = () => reject(request.error)
    })
  } catch {
    return readLocal()
  }
}

export async function addOutbox(endpoint: string, payload: Record<string, unknown>, label: string): Promise<OutboxItem> {
  const item: OutboxItem = { endpoint, payload, label, created_at: new Date().toISOString() }
  if (!hasIndexedDb()) {
    const items = readLocal()
    item.id = Date.now()
    items.push(item)
    writeLocal(items)
    notifyChanged()
    return item
  }
  try {
    const db = await openDb()
    const id = await new Promise<number>((resolve, reject) => {
      const tx = db.transaction(STORE, 'readwrite')
      const request = tx.objectStore(STORE).add(item)
      request.onsuccess = () => resolve(Number(request.result))
      request.onerror = () => reject(request.error)
    })
    item.id = id
    notifyChanged()
    return item
  } catch {
    const items = readLocal()
    item.id = Date.now()
    items.push(item)
    writeLocal(items)
    notifyChanged()
    return item
  }
}

export async function removeOutbox(id: number): Promise<void> {
  if (!hasIndexedDb()) {
    writeLocal(readLocal().filter((item) => item.id !== id))
    notifyChanged()
    return
  }
  try {
    const db = await openDb()
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE, 'readwrite')
      tx.objectStore(STORE).delete(id)
      tx.oncomplete = () => resolve()
      tx.onerror = () => reject(tx.error)
    })
  } catch {
    writeLocal(readLocal().filter((item) => item.id !== id))
  }
  notifyChanged()
}

async function setOutboxError(id: number, message: string): Promise<void> {
  if (!hasIndexedDb()) {
    const items = readLocal().map((item) => (item.id === id ? { ...item, error: message } : item))
    writeLocal(items)
    notifyChanged()
    return
  }
  try {
    const db = await openDb()
    const items = await listOutbox()
    const found = items.find((item) => item.id === id)
    if (!found) return
    found.error = message
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE, 'readwrite')
      tx.objectStore(STORE).put(found)
      tx.oncomplete = () => resolve()
      tx.onerror = () => reject(tx.error)
    })
  } catch {
    /* ignorieren – Eintrag bleibt in der Queue */
  }
  notifyChanged()
}

let syncing = false

export interface SyncResult {
  synced: number
  failed: number
  remaining: number
}

export async function syncOutbox(): Promise<SyncResult> {
  const result: SyncResult = { synced: 0, failed: 0, remaining: 0 }
  if (syncing || !navigator.onLine) return result
  syncing = true
  try {
    const items = await listOutbox()
    for (const item of items) {
      if (item.error) continue // fehlerhafte Einträge nicht endlos wiederholen – Nutzer entscheidet
      try {
        await apiFetch(item.endpoint, { method: 'POST', body: item.payload })
        if (item.id !== undefined) await removeOutbox(item.id)
        result.synced += 1
      } catch (error) {
        if (error instanceof ApiError && error.status === 0) break // kein Netz → später erneut
        result.failed += 1
        const message = error instanceof ApiError ? error.message : 'Unbekannter Fehler beim Synchronisieren.'
        if (item.id !== undefined) await setOutboxError(item.id, message)
      }
    }
    result.remaining = (await listOutbox()).filter((item) => !item.error).length
  } finally {
    syncing = false
    notifyChanged()
  }
  return result
}
