import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Download, Package, Plus, QrCode, Search, Trash2 } from 'lucide-react'
import { useApi } from '../lib/hooks'
import { apiDelete, apiPost, errorMessage } from '../lib/api'
import type { Brew, Keg } from '../lib/types'
import { formatDate, formatNumber, todayIso } from '../lib/format'
import { useToast } from '../components/Toast'
import {
  Badge,
  Button,
  ConfirmDialog,
  DataTable,
  EmptyState,
  ErrorState,
  Field,
  LoadingState,
  Modal,
  PageHeader,
  type TableColumn,
} from '../components/ui'

const STATUS_LABELS: Record<string, string> = {
  voll: 'Voll',
  zugestellt: 'Zugestellt',
  leer: 'Leer beim Kunden',
  zurueck: 'Zurück im Lager',
  gereinigt: 'Gereinigt',
}

function statusTone(status: string): string {
  if (status === 'voll') return 'green'
  if (status === 'zugestellt') return 'amber'
  if (status === 'leer') return 'blue'
  return 'gray'
}

function FillModal({ brewId, onClose, onSaved }: { brewId: string | null; onClose: () => void; onSaved: () => void }) {
  const { show } = useToast()
  const { data: brews } = useApi<Brew[]>('/api/brews/')
  const [form, setForm] = useState({
    brew: brewId ?? '',
    kind: 'keg',
    capacity_l: '30',
    count: '1',
    filled_at: todayIso(),
    note: '',
  })
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const changeKind = (kind: string) => {
    const capacity = kind === 'fass' ? '50' : kind === 'flasche' ? '0.5' : '30'
    setForm((current) => ({ ...current, kind, capacity_l: capacity }))
  }

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    setError(null)
    if (!form.brew) {
      setError('Bitte einen Sud auswählen.')
      return
    }
    if (!form.count || Number(form.count) < 1) {
      setError('Bitte mindestens 1 Gebinde anlegen.')
      return
    }
    if (!form.capacity_l || Number(form.capacity_l) <= 0) {
      setError('Bitte eine Füllmenge größer als 0 eintragen.')
      return
    }
    setBusy(true)
    try {
      const created = await apiPost<Keg[]>('/api/kegs/fill/', {
        brew: Number(form.brew),
        kind: form.kind,
        capacity_l: form.capacity_l,
        count: Number(form.count),
        filled_at: form.filled_at,
        note: form.note,
      })
      const codes = created.map((keg) => keg.code)
      show(
        created.length === 1
          ? `Gebinde ${codes[0]} angelegt.`
          : `${created.length} Gebinde angelegt: ${codes[0]} – ${codes[codes.length - 1]}.`,
      )
      onSaved()
      onClose()
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  const brewsSelectable = (brews ?? []).filter((brew) => brew.status !== 'archiviert' || String(brew.id) === form.brew)

  return (
    <Modal
      title="Gebinde abfüllen"
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            Abbrechen
          </Button>
          <Button variant="primary" type="submit" form="fill-form" loading={busy} icon={<Package size={15} />}>
            Abfüllen
          </Button>
        </>
      }
    >
      <form id="fill-form" onSubmit={submit} noValidate>
        {error ? (
          <div className="form-error-box" role="alert">
            {error}
          </div>
        ) : null}
        <div className="form-grid">
          <Field label="Sud" required className="span-2">
            <select className="input" value={form.brew} onChange={(e) => setForm({ ...form, brew: e.target.value })}>
              <option value="">– Sud wählen –</option>
              {brewsSelectable.map((brew) => (
                <option key={brew.id} value={brew.id}>
                  {brew.brew_number} · {brew.recipe_name} ({brew.status_display})
                </option>
              ))}
            </select>
          </Field>
          <Field label="Gebindeart">
            <select className="input" value={form.kind} onChange={(e) => changeKind(e.target.value)}>
              <option value="keg">Keg</option>
              <option value="fass">Fass</option>
              <option value="flasche">Flasche</option>
            </select>
          </Field>
          <Field label="Füllmenge (l)" required>
            <input className="input" type="number" step="0.01" min="0.01" value={form.capacity_l} onChange={(e) => setForm({ ...form, capacity_l: e.target.value })} />
          </Field>
          <Field label="Anzahl" required hint="1–500; fortlaufende Kennungen">
            <input className="input" type="number" step="1" min="1" max="500" value={form.count} onChange={(e) => setForm({ ...form, count: e.target.value })} />
          </Field>
          <Field label="Abfülldatum">
            <input className="input" type="date" value={form.filled_at} onChange={(e) => setForm({ ...form, filled_at: e.target.value })} />
          </Field>
          <Field label="Notiz" className="span-2">
            <input className="input" value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} placeholder="optional" />
          </Field>
        </div>
      </form>
    </Modal>
  )
}

function StatusModal({ keg, onClose, onSaved }: { keg: Keg; onClose: () => void; onSaved: () => void }) {
  const { show } = useToast()
  const [status, setStatus] = useState(keg.status)
  const [busy, setBusy] = useState(false)

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    setBusy(true)
    try {
      await apiPost(`/api/kegs/${keg.id}/status/`, { status })
      show(`${keg.code}: Status „${STATUS_LABELS[status]}“ gesetzt.`)
      onSaved()
      onClose()
    } catch (err) {
      show(errorMessage(err), 'error')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal
      title={`Status ändern: ${keg.code}`}
      onClose={onClose}
      size="sm"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            Abbrechen
          </Button>
          <Button variant="primary" type="submit" form="status-form" loading={busy}>
            Speichern
          </Button>
        </>
      }
    >
      <form id="status-form" onSubmit={submit}>
        <div className="stack" style={{ gap: 2 }}>
          {Object.entries(STATUS_LABELS).map(([value, label]) => (
            <label key={value} className="checkbox-row" style={{ minHeight: 46 }}>
              <input type="radio" name="keg-status" value={value} checked={status === value} onChange={() => setStatus(value)} />
              {label}
            </label>
          ))}
        </div>
      </form>
    </Modal>
  )
}

function QrModal({ keg, onClose }: { keg: Keg; onClose: () => void }) {
  const { show } = useToast()
  const [copied, setCopied] = useState(false)
  const base = encodeURIComponent(window.location.origin)
  const traceUrl = `${window.location.origin}${keg.trace_path}`

  const copy = async () => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(traceUrl)
      } else {
        const area = document.createElement('textarea')
        area.value = traceUrl
        document.body.appendChild(area)
        area.select()
        document.execCommand('copy')
        document.body.removeChild(area)
      }
      setCopied(true)
      show('Rückverfolgungs-Link kopiert.')
    } catch {
      show('Kopieren nicht möglich – bitte den Link manuell markieren.', 'warn')
    }
  }

  return (
    <Modal title={`Gebinde ${keg.code}`} onClose={onClose}>
      <div className="qr-box">
        <img src={`/api/kegs/${keg.id}/qr.svg?base=${base}`} alt={`QR-Code für Gebinde ${keg.code}`} width={220} height={220} />
        <div>
          <div className="list-title">
            {keg.recipe_name} · {formatNumber(keg.capacity_l, 1)} l {keg.kind_display}
          </div>
          <div className="list-sub">
            Sud {keg.brew_number} · abgefüllt {formatDate(keg.filled_at)} · {keg.status_display}
          </div>
        </div>
        <p className="small muted">
          Der QR-Code führt zur öffentlichen Rückverfolgbarkeit (Sud, Rezept, Zutaten, Allergene) – ohne Login,
          ohne Kunden- oder Preisdaten.
        </p>
        <div className="row" style={{ justifyContent: 'center' }}>
          <a className="btn btn-secondary btn-sm" href={`/api/kegs/${keg.id}/label.pdf?base=${base}`} target="_blank" rel="noreferrer">
            <Download size={14} aria-hidden="true" /> Label-PDF
          </a>
          <a className="btn btn-secondary btn-sm" href={keg.trace_path} target="_blank" rel="noreferrer">
            Rückverfolgbarkeit öffnen
          </a>
          <Button size="sm" variant="ghost" onClick={() => void copy()}>
            {copied ? 'Kopiert' : 'Link kopieren'}
          </Button>
        </div>
      </div>
    </Modal>
  )
}

export default function KegsPage() {
  const { show } = useToast()
  const [searchParams, setSearchParams] = useSearchParams()
  const { data: kegs, loading, error, reload } = useApi<Keg[]>('/api/kegs/')
  const [search, setSearch] = useState(searchParams.get('q') ?? '')
  const [statusFilter, setStatusFilter] = useState('alle')
  const [fillOpen, setFillOpen] = useState(false)
  const [fillBrewId, setFillBrewId] = useState<string | null>(null)
  const [qrKeg, setQrKeg] = useState<Keg | null>(null)
  const [statusKeg, setStatusKeg] = useState<Keg | null>(null)
  const [deleting, setDeleting] = useState<Keg | null>(null)
  const [deleteBusy, setDeleteBusy] = useState(false)

  useEffect(() => {
    if (searchParams.get('neu') === '1') {
      setFillBrewId(searchParams.get('brew'))
      setFillOpen(true)
      const next = new URLSearchParams(searchParams)
      next.delete('neu')
      next.delete('brew')
      setSearchParams(next, { replace: true })
    }
  }, [searchParams, setSearchParams])

  const filtered = useMemo(() => {
    const list = kegs ?? []
    const query = search.trim().toLowerCase()
    return list.filter((keg) => {
      if (statusFilter !== 'alle' && keg.status !== statusFilter) return false
      if (!query) return true
      return (
        keg.code.toLowerCase().includes(query) ||
        keg.brew_number.toLowerCase().includes(query) ||
        keg.recipe_name.toLowerCase().includes(query)
      )
    })
  }, [kegs, search, statusFilter])

  const columns: TableColumn<Keg>[] = [
    {
      label: 'Kennung',
      render: (keg) => (
        <div>
          <div className="list-title">{keg.code}</div>
          <div className="list-sub">
            {keg.kind_display} · {formatNumber(keg.capacity_l, 1)} l
          </div>
        </div>
      ),
    },
    {
      label: 'Sud',
      render: (keg) => (
        <div>
          <div className="list-title" style={{ fontSize: 13.5 }}>
            {keg.brew_number}
          </div>
          <div className="list-sub">{keg.recipe_name}</div>
        </div>
      ),
    },
    { label: 'Abgefüllt', render: (keg) => formatDate(keg.filled_at) },
    { label: 'Status', render: (keg) => <Badge tone={statusTone(keg.status)}>{keg.status_display}</Badge> },
    {
      label: 'Aktionen',
      isActions: true,
      render: (keg) => (
        <div className="table-actions">
          <Button size="sm" variant="secondary" icon={<QrCode size={14} />} onClick={() => setQrKeg(keg)}>
            QR / Label
          </Button>
          <Button size="sm" variant="secondary" onClick={() => setStatusKeg(keg)}>
            Status
          </Button>
          <Button size="sm" variant="danger-ghost" icon={<Trash2 size={14} />} onClick={() => setDeleting(keg)} aria-label={`${keg.code} löschen`} />
        </div>
      ),
    },
  ]

  const confirmDelete = async () => {
    if (!deleting) return
    setDeleteBusy(true)
    try {
      await apiDelete(`/api/kegs/${deleting.id}/`)
      show(`Gebinde ${deleting.code} gelöscht.`)
      setDeleting(null)
      reload()
    } catch (err) {
      show(errorMessage(err), 'error')
    } finally {
      setDeleteBusy(false)
    }
  }

  const statusTabs = [{ value: 'alle', label: 'Alle' }, ...Object.entries(STATUS_LABELS).map(([value, label]) => ({ value, label }))]

  return (
    <>
      <PageHeader
        title="Abfüllung & Gebinde"
        subtitle="Kegs, Fässer und Flaschen mit eindeutiger Kennung, QR-Code und lückenloser Rückverfolgbarkeit."
        actions={
          <>
            <a className="btn btn-secondary" href="/api/kegs/?export=csv">
              <Download size={15} aria-hidden="true" /> CSV
            </a>
            <Button variant="primary" icon={<Plus size={16} />} onClick={() => { setFillBrewId(null); setFillOpen(true) }}>
              Abfüllen
            </Button>
          </>
        }
      />

      {loading && !kegs ? (
        <LoadingState label="Lade Gebinde …" />
      ) : error && !kegs ? (
        <ErrorState message={error} onRetry={reload} />
      ) : (
        <div className="card">
          <div className="tabs" role="tablist" aria-label="Nach Status filtern">
            {statusTabs.map((tab) => (
              <button
                key={tab.value}
                type="button"
                role="tab"
                aria-selected={statusFilter === tab.value}
                className={`tab ${statusFilter === tab.value ? 'active' : ''}`}
                onClick={() => setStatusFilter(tab.value)}
              >
                {tab.label}
              </button>
            ))}
          </div>
          <div className="toolbar">
            <div className="search-box">
              <Search size={16} aria-hidden="true" />
              <input
                className="input"
                placeholder="Kennung, Sud oder Rezept suchen …"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                aria-label="Gebinde durchsuchen"
              />
            </div>
            <span className="small muted">{filtered.length} Gebinde</span>
          </div>

          {filtered.length === 0 && (kegs?.length ?? 0) === 0 ? (
            <EmptyState
              icon={<Package size={24} aria-hidden="true" />}
              title="Noch nichts abgefüllt"
              description="Fülle deinen ersten Sud in Kegs, Fässer oder Flaschen ab. Jedes Gebinde bekommt eine Kennung und einen QR-Code für die Rückverfolgbarkeit."
              action={
                <Button variant="primary" icon={<Plus size={16} />} onClick={() => { setFillBrewId(null); setFillOpen(true) }}>
                  Erstes Gebinde abfüllen
                </Button>
              }
            />
          ) : filtered.length === 0 ? (
            <EmptyState title="Keine Treffer" description="Kein Gebinde passt zu Filter oder Suche." />
          ) : (
            <DataTable columns={columns} rows={filtered} rowKey={(keg) => keg.id} />
          )}
        </div>
      )}

      {fillOpen ? (
        <FillModal
          brewId={fillBrewId}
          onClose={() => setFillOpen(false)}
          onSaved={reload}
        />
      ) : null}
      {qrKeg ? <QrModal keg={qrKeg} onClose={() => setQrKeg(null)} /> : null}
      {statusKeg ? <StatusModal keg={statusKeg} onClose={() => setStatusKeg(null)} onSaved={reload} /> : null}
      {deleting ? (
        <ConfirmDialog
          title="Gebinde löschen?"
          message={`${deleting.code} wird dauerhaft gelöscht. Der öffentliche QR-Link funktioniert danach nicht mehr.`}
          busy={deleteBusy}
          onConfirm={() => void confirmDelete()}
          onCancel={() => setDeleting(null)}
        />
      ) : null}
    </>
  )
}
