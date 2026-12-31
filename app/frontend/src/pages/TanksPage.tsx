import { useState, type FormEvent } from 'react'
import { Layers, Pencil, Plus, Trash2 } from 'lucide-react'
import { useApi } from '../lib/hooks'
import { apiDelete, apiPost, apiPut, errorMessage } from '../lib/api'
import type { Brew, Tank, TankAssignment } from '../lib/types'
import { formatDateTime, formatNumber } from '../lib/format'
import { useToast } from '../components/Toast'
import {
  Badge,
  Button,
  ConfirmDialog,
  EmptyState,
  ErrorState,
  Field,
  LoadingState,
  Modal,
  PageHeader,
} from '../components/ui'

const KIND_LABELS: Record<string, string> = { gaertank: 'Gärtank', lagertank: 'Lagertank', sonstiges: 'Sonstiges' }

function TankFormModal({ tank, onClose, onSaved }: { tank: Tank | null; onClose: () => void; onSaved: () => void }) {
  const { show } = useToast()
  const [form, setForm] = useState({
    name: tank?.name ?? '',
    capacity_l: tank?.capacity_l ?? '50',
    kind: tank?.kind ?? 'gaertank',
    location: tank?.location ?? '',
    notes: tank?.notes ?? '',
    active: tank?.active ?? true,
  })
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    setError(null)
    if (!form.name.trim()) {
      setError('Bitte einen Namen für den Tank eingeben.')
      return
    }
    if (!form.capacity_l || Number(form.capacity_l) <= 0) {
      setError('Bitte ein Fassungsvermögen größer als 0 eintragen.')
      return
    }
    setBusy(true)
    try {
      const payload = { ...form, name: form.name.trim() }
      if (tank) await apiPut(`/api/tanks/${tank.id}/`, payload)
      else await apiPost('/api/tanks/', payload)
      show(tank ? 'Tank gespeichert.' : 'Tank angelegt.')
      onSaved()
      onClose()
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal
      title={tank ? `Tank bearbeiten: ${tank.name}` : 'Neuer Tank'}
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            Abbrechen
          </Button>
          <Button variant="primary" type="submit" form="tank-form" loading={busy}>
            Speichern
          </Button>
        </>
      }
    >
      <form id="tank-form" onSubmit={submit} noValidate>
        {error ? (
          <div className="form-error-box" role="alert">
            {error}
          </div>
        ) : null}
        <div className="form-grid">
          <Field label="Name" required className="span-2">
            <input className="input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="z. B. Gärtank 1" autoFocus />
          </Field>
          <Field label="Fassungsvermögen (l)" required>
            <input className="input" type="number" step="0.1" min="0" value={form.capacity_l} onChange={(e) => setForm({ ...form, capacity_l: e.target.value })} />
          </Field>
          <Field label="Art">
            <select className="input" value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value })}>
              {Object.entries(KIND_LABELS).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Standort" className="span-2">
            <input className="input" value={form.location} onChange={(e) => setForm({ ...form, location: e.target.value })} placeholder="z. B. Sudhaus" />
          </Field>
          <label className="checkbox-row span-2">
            <input type="checkbox" checked={form.active} onChange={(e) => setForm({ ...form, active: e.target.checked })} />
            Tank ist aktiv (kann belegt werden)
          </label>
          <Field label="Notizen" className="span-2">
            <textarea className="input" value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
          </Field>
        </div>
      </form>
    </Modal>
  )
}

function AssignModal({
  tank,
  brews,
  onClose,
  onSaved,
}: {
  tank: Tank
  brews: Brew[]
  onClose: () => void
  onSaved: () => void
}) {
  const { show } = useToast()
  const [brewId, setBrewId] = useState('')
  const [note, setNote] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const selectable = brews.filter((brew) => brew.status !== 'archiviert')

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    setError(null)
    if (!brewId) {
      setError('Bitte einen Sud auswählen.')
      return
    }
    setBusy(true)
    try {
      await apiPost('/api/tank-assignments/', { tank: tank.id, brew: Number(brewId), note })
      show(`Tank ${tank.name} belegt.`)
      onSaved()
      onClose()
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal
      title={`Tank belegen: ${tank.name}`}
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            Abbrechen
          </Button>
          <Button variant="primary" type="submit" form="assign-form" loading={busy}>
            Belegen
          </Button>
        </>
      }
    >
      <form id="assign-form" onSubmit={submit} noValidate>
        {error ? (
          <div className="form-error-box" role="alert">
            {error}
          </div>
        ) : null}
        {selectable.length === 0 ? (
          <p className="small muted">Es gibt noch keine Sude, die du einlagern könntest.</p>
        ) : (
          <div className="form-grid">
            <Field label="Sud" required className="span-2">
              <select className="input" value={brewId} onChange={(e) => setBrewId(e.target.value)}>
                <option value="">– Sud wählen –</option>
                {selectable.map((brew) => (
                  <option key={brew.id} value={brew.id}>
                    {brew.brew_number} · {brew.recipe_name} ({brew.status_display})
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Notiz" className="span-2">
              <input className="input" value={note} onChange={(e) => setNote(e.target.value)} placeholder="optional" />
            </Field>
          </div>
        )}
        <p className="small muted" style={{ marginTop: 10 }}>
          Eine bestehende Belegung dieses Tanks sowie ein früherer Tank desselben Suds werden automatisch beendet.
        </p>
      </form>
    </Modal>
  )
}

export default function TanksPage() {
  const { show } = useToast()
  const { data: tanks, loading, error, reload } = useApi<Tank[]>('/api/tanks/')
  const { data: brews } = useApi<Brew[]>('/api/brews/')
  const { data: history, reload: reloadHistory } = useApi<TankAssignment[]>('/api/tank-assignments/')
  const [formTarget, setFormTarget] = useState<Tank | null | 'new'>(null)
  const [assignTarget, setAssignTarget] = useState<Tank | null>(null)
  const [deleting, setDeleting] = useState<Tank | null>(null)
  const [deleteBusy, setDeleteBusy] = useState(false)
  const [releaseBusy, setReleaseBusy] = useState<number | null>(null)

  const reloadAll = () => {
    reload()
    reloadHistory()
  }

  const release = async (tank: Tank) => {
    if (!tank.active_assignment) return
    setReleaseBusy(tank.id)
    try {
      await apiPost(`/api/tank-assignments/${tank.active_assignment.id}/end/`)
      show(`Tank ${tank.name} freigegeben.`)
      reloadAll()
    } catch (err) {
      show(errorMessage(err), 'error')
    } finally {
      setReleaseBusy(null)
    }
  }

  const confirmDelete = async () => {
    if (!deleting) return
    setDeleteBusy(true)
    try {
      await apiDelete(`/api/tanks/${deleting.id}/`)
      show(`Tank „${deleting.name}“ gelöscht.`)
      setDeleting(null)
      reloadAll()
    } catch (err) {
      show(errorMessage(err), 'error')
    } finally {
      setDeleteBusy(false)
    }
  }

  return (
    <>
      <PageHeader
        title="Tanks & Belegung"
        subtitle="Wer steht wo? Behalte Gär- und Lagertanks samt Historie im Blick."
        actions={
          <Button variant="primary" icon={<Plus size={16} />} onClick={() => setFormTarget('new')}>
            Neuer Tank
          </Button>
        }
      />

      {loading && !tanks ? (
        <LoadingState label="Lade Tanks …" />
      ) : error && !tanks ? (
        <ErrorState message={error} onRetry={reload} />
      ) : (tanks ?? []).length === 0 ? (
        <div className="card">
          <EmptyState
            icon={<Layers size={24} aria-hidden="true" />}
            title="Noch keine Tanks angelegt"
            description="Lege deine Tanks an (z. B. Gärtank 1 mit 50 l) und ordne ihnen Sude zu. So siehst du immer, was wo gärt."
            action={
              <Button variant="primary" icon={<Plus size={16} />} onClick={() => setFormTarget('new')}>
                Ersten Tank anlegen
              </Button>
            }
          />
        </div>
      ) : (
        <div className="grid three-col">
          {(tanks ?? []).map((tank) => (
            <section className="card" key={tank.id} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div className="row-between" style={{ alignItems: 'flex-start' }}>
                <div style={{ minWidth: 0 }}>
                  <div className="list-title" style={{ fontSize: 17 }}>
                    {tank.name}
                  </div>
                  <div className="list-sub">
                    {tank.kind_display} · {formatNumber(tank.capacity_l, 0)} l{tank.location ? ` · ${tank.location}` : ''}
                  </div>
                </div>
                {!tank.active ? <Badge tone="gray">inaktiv</Badge> : tank.active_assignment ? <Badge tone="amber">belegt</Badge> : <Badge tone="green">frei</Badge>}
              </div>

              {tank.active_assignment ? (
                <div style={{ background: 'var(--accent-soft)', borderRadius: 10, padding: '10px 12px' }}>
                  <div style={{ fontWeight: 650 }}>{tank.active_assignment.brew_number}</div>
                  <div className="small">{tank.active_assignment.recipe_name}</div>
                  <div className="small muted">seit {formatDateTime(tank.active_assignment.started_at)}</div>
                </div>
              ) : (
                <p className="small muted">Tank ist frei.</p>
              )}
              {tank.notes ? <p className="small muted">{tank.notes}</p> : null}

              <div className="row" style={{ marginTop: 'auto' }}>
                {tank.active_assignment ? (
                  <Button size="sm" variant="secondary" onClick={() => void release(tank)} loading={releaseBusy === tank.id}>
                    Freigeben
                  </Button>
                ) : (
                  <Button size="sm" variant="primary" disabled={!tank.active} onClick={() => setAssignTarget(tank)}>
                    Belegen
                  </Button>
                )}
                <Button size="sm" variant="ghost" icon={<Pencil size={14} />} onClick={() => setFormTarget(tank)}>
                  Bearbeiten
                </Button>
                <Button size="sm" variant="danger-ghost" icon={<Trash2 size={14} />} onClick={() => setDeleting(tank)}>
                  Löschen
                </Button>
              </div>
            </section>
          ))}
        </div>
      )}

      {(history ?? []).length > 0 ? (
        <section className="card" style={{ marginTop: 16 }}>
          <div className="card-title">
            <span>Belegungshistorie</span>
            <span className="small muted">{history?.length} Einträge</span>
          </div>
          {(history ?? []).slice(0, 12).map((assignment) => (
            <div key={assignment.id} className="list-item">
              <div className="list-main">
                <div className="list-title">
                  {assignment.tank_name} <span className="muted">·</span> {assignment.brew_number}{' '}
                  <span className="muted small">{assignment.recipe_name}</span>
                </div>
                <div className="list-sub">
                  {formatDateTime(assignment.started_at)} – {assignment.ended_at ? formatDateTime(assignment.ended_at) : 'jetzt'}
                </div>
              </div>
              {assignment.is_active ? <Badge tone="amber">aktiv</Badge> : <Badge tone="gray">beendet</Badge>}
            </div>
          ))}
        </section>
      ) : null}

      {formTarget ? (
        <TankFormModal
          tank={formTarget === 'new' ? null : formTarget}
          onClose={() => setFormTarget(null)}
          onSaved={reloadAll}
        />
      ) : null}
      {assignTarget ? (
        <AssignModal
          tank={assignTarget}
          brews={brews ?? []}
          onClose={() => setAssignTarget(null)}
          onSaved={reloadAll}
        />
      ) : null}
      {deleting ? (
        <ConfirmDialog
          title="Tank löschen?"
          message={`„${deleting.name}“ wird gelöscht – auch die Belegungshistorie dieses Tanks geht verloren. Sude bleiben erhalten.`}
          busy={deleteBusy}
          onConfirm={() => void confirmDelete()}
          onCancel={() => setDeleting(null)}
        />
      ) : null}
    </>
  )
}
