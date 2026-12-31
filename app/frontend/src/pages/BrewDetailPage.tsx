import { useState, type FormEvent } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ChevronLeft, FileText, Layers, Pencil, Plus, Save, Thermometer, Trash2 } from 'lucide-react'
import { useApi } from '../lib/hooks'
import { apiDelete, apiPost, errorMessage, isNetworkError } from '../lib/api'
import { addOutbox } from '../lib/offline'
import type { Brew, BrewLogEntry, Keg, Reading, Recipe, Tank, TankAssignment } from '../lib/types'
import { formatDate, formatDateTime, formatNumber, nowLocalInput, localInputToIso } from '../lib/format'
import { useToast } from '../components/Toast'
import { BrewFormModal, BREW_STATUSES } from '../components/BrewFormModal'
import { OutboxList } from '../components/OutboxList'
import {
  Badge,
  Button,
  ConfirmDialog,
  DataTable,
  EmptyState,
  ErrorState,
  Field,
  LoadingState,
  PageHeader,
  type TableColumn,
} from '../components/ui'

const STEP_LABELS: Record<string, string> = {
  maischen: 'Maischen',
  laeutern: 'Läutern',
  kochen: 'Kochen',
  whirlpool: 'Whirlpool',
  kuehlen: 'Kühlen',
  gaerung: 'Gärung',
  abfuellung: 'Abfüllung',
  sonstiges: 'Sonstiges',
}

export default function BrewDetailPage() {
  const { id } = useParams<{ id: string }>()
  const { show } = useToast()
  const brewState = useApi<Brew>(id ? `/api/brews/${id}/` : null)
  const readingsState = useApi<Reading[]>(id ? `/api/fermentation-readings/?brew=${id}` : null)
  const logsState = useApi<BrewLogEntry[]>(id ? `/api/brew-logs/?brew=${id}` : null)
  const tanksState = useApi<Tank[]>('/api/tanks/')
  const assignmentsState = useApi<TankAssignment[]>(id ? `/api/tank-assignments/?brew=${id}` : null)
  const kegsState = useApi<Keg[]>(id ? `/api/kegs/?brew=${id}` : null)
  const recipesState = useApi<Recipe[]>('/api/recipes/')

  const [editOpen, setEditOpen] = useState(false)
  const [tankChoice, setTankChoice] = useState('')
  const [tankBusy, setTankBusy] = useState(false)
  const [readingForm, setReadingForm] = useState({ temp: '', gravity: '', ph: '', note: '', measured_at: nowLocalInput() })
  const [readingError, setReadingError] = useState<string | null>(null)
  const [readingBusy, setReadingBusy] = useState(false)
  const [logForm, setLogForm] = useState({ step: 'kochen', note: '', at: nowLocalInput() })
  const [logError, setLogError] = useState<string | null>(null)
  const [logBusy, setLogBusy] = useState(false)
  const [deleteTarget, setDeleteTarget] = useState<{ type: 'reading' | 'log'; id: number } | null>(null)
  const [deleteBusy, setDeleteBusy] = useState(false)

  const brew = brewState.data
  if (brewState.loading && !brew) return <LoadingState label="Lade Sud …" />
  if (brewState.error && !brew) return <ErrorState message={brewState.error} onRetry={brewState.reload} />
  if (!brew) return null

  const reloadAll = () => {
    brewState.reload()
    readingsState.reload()
    logsState.reload()
    assignmentsState.reload()
    kegsState.reload()
  }

  const freeTanks = (tanksState.data ?? []).filter((tank) => tank.active && !tank.active_assignment)

  const assignTank = async () => {
    if (!tankChoice) {
      show('Bitte einen Tank auswählen.', 'warn')
      return
    }
    setTankBusy(true)
    try {
      await apiPost('/api/tank-assignments/', { tank: Number(tankChoice), brew: brew.id })
      show('Tank zugewiesen.')
      setTankChoice('')
      reloadAll()
      tanksState.reload()
    } catch (err) {
      show(errorMessage(err), 'error')
    } finally {
      setTankBusy(false)
    }
  }

  const releaseTank = async () => {
    if (!brew.active_tank) return
    setTankBusy(true)
    try {
      await apiPost(`/api/tank-assignments/${brew.active_tank.id}/end/`)
      show('Tank freigegeben.')
      reloadAll()
      tanksState.reload()
    } catch (err) {
      show(errorMessage(err), 'error')
    } finally {
      setTankBusy(false)
    }
  }

  const submitReading = async (event: FormEvent) => {
    event.preventDefault()
    setReadingError(null)
    if (!readingForm.temp && !readingForm.gravity && !readingForm.ph) {
      setReadingError('Bitte mindestens Temperatur, Spindelwert oder pH-Wert eintragen.')
      return
    }
    const payload = {
      brew: brew.id,
      measured_at: localInputToIso(readingForm.measured_at),
      temp_c: readingForm.temp || null,
      gravity_plato: readingForm.gravity || null,
      ph: readingForm.ph || null,
      note: readingForm.note,
    }
    setReadingBusy(true)
    try {
      await apiPost('/api/fermentation-readings/', payload)
      show('Messung gespeichert.')
      setReadingForm({ temp: '', gravity: '', ph: '', note: '', measured_at: nowLocalInput() })
      readingsState.reload()
      brewState.reload()
    } catch (err) {
      if (isNetworkError(err)) {
        const parts = [readingForm.temp ? `${readingForm.temp} °C` : '', readingForm.gravity ? `${readingForm.gravity} °P` : ''].filter(Boolean)
        await addOutbox('/api/fermentation-readings/', payload, `Gärungsmessung ${brew.brew_number}: ${parts.join(' / ') || 'Messwert'}`)
        show('Offline gespeichert – wird automatisch synchronisiert.', 'info')
        setReadingForm({ temp: '', gravity: '', ph: '', note: '', measured_at: nowLocalInput() })
      } else {
        setReadingError(errorMessage(err))
      }
    } finally {
      setReadingBusy(false)
    }
  }

  const submitLog = async (event: FormEvent) => {
    event.preventDefault()
    setLogError(null)
    if (!logForm.note.trim()) {
      setLogError('Bitte eine Notiz eingeben.')
      return
    }
    const payload = { brew: brew.id, at: localInputToIso(logForm.at), step: logForm.step, note: logForm.note.trim() }
    setLogBusy(true)
    try {
      await apiPost('/api/brew-logs/', payload)
      show('Protokolleintrag gespeichert.')
      setLogForm({ step: 'kochen', note: '', at: nowLocalInput() })
      logsState.reload()
    } catch (err) {
      if (isNetworkError(err)) {
        await addOutbox('/api/brew-logs/', payload, `Sudnotiz ${brew.brew_number} (${STEP_LABELS[logForm.step] ?? logForm.step})`)
        show('Offline gespeichert – wird automatisch synchronisiert.', 'info')
        setLogForm({ step: 'kochen', note: '', at: nowLocalInput() })
      } else {
        setLogError(errorMessage(err))
      }
    } finally {
      setLogBusy(false)
    }
  }

  const confirmDelete = async () => {
    if (!deleteTarget) return
    setDeleteBusy(true)
    try {
      const path = deleteTarget.type === 'reading' ? `/api/fermentation-readings/${deleteTarget.id}/` : `/api/brew-logs/${deleteTarget.id}/`
      await apiDelete(path)
      show(deleteTarget.type === 'reading' ? 'Messung gelöscht.' : 'Protokolleintrag gelöscht.')
      setDeleteTarget(null)
      reloadAll()
    } catch (err) {
      show(errorMessage(err), 'error')
    } finally {
      setDeleteBusy(false)
    }
  }

  const readingColumns: TableColumn<Reading>[] = [
    { label: 'Zeitpunkt', render: (reading) => formatDateTime(reading.measured_at) },
    { label: 'Temperatur', className: 'num', render: (reading) => (reading.temp_c !== null ? `${formatNumber(reading.temp_c, 1)} °C` : '–') },
    { label: 'Spindelwert', className: 'num', render: (reading) => (reading.gravity_plato !== null ? `${formatNumber(reading.gravity_plato, 2)} °P` : '–') },
    { label: 'pH', className: 'num', render: (reading) => (reading.ph !== null ? formatNumber(reading.ph, 2) : '–') },
    { label: 'Notiz', render: (reading) => reading.note || <span className="muted">–</span> },
    {
      label: 'Aktionen',
      isActions: true,
      render: (reading) =>
        reading.id !== undefined ? (
          <div className="table-actions">
            <Button size="sm" variant="danger-ghost" icon={<Trash2 size={14} />} onClick={() => setDeleteTarget({ type: 'reading', id: reading.id as number })}>
              Löschen
            </Button>
          </div>
        ) : null,
    },
  ]

  const assignments = assignmentsState.data ?? []
  const logs = logsState.data ?? []
  const kegs = kegsState.data ?? []

  return (
    <>
      <Link to="/sude" className="back-link">
        <ChevronLeft size={15} aria-hidden="true" /> Alle Sude
      </Link>
      <PageHeader
        title={`${brew.brew_number} · ${brew.recipe_name}`}
        subtitle={`${brew.recipe_style || 'ohne Sortenangabe'} · Braudatum ${formatDate(brew.brewed_on)}`}
        actions={
          <>
            <a className="btn btn-secondary" href={`/api/brews/${brew.id}/protocol.pdf`} target="_blank" rel="noreferrer">
              <FileText size={16} aria-hidden="true" /> Protokoll-PDF
            </a>
            <Button icon={<Pencil size={15} />} onClick={() => setEditOpen(true)}>
              Bearbeiten
            </Button>
          </>
        }
      />

      <OutboxList endpointPrefix="/api/" />

      <div className="grid two-col" style={{ marginTop: 16 }}>
        <section className="card">
          <div className="card-title">
            <span>Stammdaten</span>
            <Badge tone={brew.status === 'abgefuellt' ? 'green' : brew.status === 'geplant' ? 'blue' : 'amber'}>{brew.status_display}</Badge>
          </div>
          <dl className="kv">
            <dt>Rezept</dt>
            <dd>
              <Link to="/rezepte">{brew.recipe_name}</Link>
            </dd>
            <dt>Braudatum</dt>
            <dd>{formatDate(brew.brewed_on)}</dd>
            <dt>Ausbeute</dt>
            <dd>{brew.volume_l ? `${formatNumber(brew.volume_l, 1)} l` : '–'}</dd>
            <dt>Stammwürze</dt>
            <dd>{brew.og_plato ? `${formatNumber(brew.og_plato, 2)} °P` : '–'}</dd>
            <dt>Endvergärung</dt>
            <dd>{brew.fg_plato ? `${formatNumber(brew.fg_plato, 2)} °P` : '–'}</dd>
            <dt>Alkohol (geschätzt)</dt>
            <dd>{brew.calculated_abv ? `${formatNumber(brew.calculated_abv, 1)} % vol` : '–'}</dd>
            <dt>Notizen</dt>
            <dd style={{ whiteSpace: 'pre-wrap' }}>{brew.notes || '–'}</dd>
          </dl>
        </section>

        <section className="card">
          <div className="card-title">
            <span>
              <Layers size={17} aria-hidden="true" style={{ verticalAlign: -3, marginRight: 6 }} />
              Tank
            </span>
          </div>
          {brew.active_tank ? (
            <div className="stack" style={{ gap: 12 }}>
              <div className="row-between">
                <div>
                  <div className="list-title">{brew.active_tank.tank_name}</div>
                  <div className="list-sub">belegt seit {formatDateTime(brew.active_tank.started_at)}</div>
                </div>
                <Button variant="secondary" size="sm" onClick={() => void releaseTank()} loading={tankBusy}>
                  Tank freigeben
                </Button>
              </div>
            </div>
          ) : (
            <div className="stack" style={{ gap: 10 }}>
              <p className="small muted">Dieser Sud ist aktuell in keinem Tank. Wähle einen freien Tank aus:</p>
              {freeTanks.length === 0 ? (
                <p className="small muted">
                  Kein aktiver Tank frei.{' '}
                  <Link to="/tanks">Tanks anlegen oder einen Tank freigeben</Link>.
                </p>
              ) : (
                <div className="row">
                  <select className="input" style={{ maxWidth: 260 }} value={tankChoice} onChange={(e) => setTankChoice(e.target.value)} aria-label="Freien Tank wählen">
                    <option value="">– Tank wählen –</option>
                    {freeTanks.map((tank) => (
                      <option key={tank.id} value={tank.id}>
                        {tank.name} ({tank.kind_display}, {formatNumber(tank.capacity_l, 0)} l)
                      </option>
                    ))}
                  </select>
                  <Button variant="primary" icon={<Save size={15} />} onClick={() => void assignTank()} loading={tankBusy} disabled={!tankChoice}>
                    Tank zuweisen
                  </Button>
                </div>
              )}
            </div>
          )}
          {assignments.length > 0 ? (
            <div style={{ marginTop: 14 }}>
              <div className="small muted" style={{ marginBottom: 6 }}>
                Tankhistorie
              </div>
              {assignments.map((assignment) => (
                <div key={assignment.id} className="list-item" style={{ padding: '8px 0' }}>
                  <div className="list-main">
                    <div className="list-title" style={{ fontSize: 13.5 }}>
                      {assignment.tank_name}
                    </div>
                    <div className="list-sub">
                      {formatDateTime(assignment.started_at)} – {assignment.ended_at ? formatDateTime(assignment.ended_at) : 'jetzt'}
                    </div>
                  </div>
                  {assignment.ended_at ? <Badge tone="gray">beendet</Badge> : <Badge tone="amber">aktiv</Badge>}
                </div>
              ))}
            </div>
          ) : null}
        </section>
      </div>

      <section className="card" style={{ marginTop: 16 }}>
        <div className="card-title">
          <span>
            <Thermometer size={17} aria-hidden="true" style={{ verticalAlign: -3, marginRight: 6 }} />
            Gärüberwachung
          </span>
          <span className="small muted">{readingsState.data?.length ?? 0} Messungen</span>
        </div>
        <form onSubmit={submitReading} noValidate style={{ marginBottom: 16 }}>
          {readingError ? (
            <div className="form-error-box" role="alert">
              {readingError}
            </div>
          ) : null}
          <div className="form-grid">
            <Field label="Zeitpunkt">
              <input className="input" type="datetime-local" value={readingForm.measured_at} onChange={(e) => setReadingForm({ ...readingForm, measured_at: e.target.value })} />
            </Field>
            <Field label="Temperatur (°C)">
              <input className="input" type="number" step="0.1" inputMode="decimal" value={readingForm.temp} onChange={(e) => setReadingForm({ ...readingForm, temp: e.target.value })} placeholder="z. B. 18,5" />
            </Field>
            <Field label="Spindelwert (°P)">
              <input className="input" type="number" step="0.01" inputMode="decimal" value={readingForm.gravity} onChange={(e) => setReadingForm({ ...readingForm, gravity: e.target.value })} placeholder="z. B. 5,2" />
            </Field>
            <Field label="pH-Wert">
              <input className="input" type="number" step="0.01" inputMode="decimal" value={readingForm.ph} onChange={(e) => setReadingForm({ ...readingForm, ph: e.target.value })} />
            </Field>
            <Field label="Notiz" className="span-2">
              <input className="input" value={readingForm.note} onChange={(e) => setReadingForm({ ...readingForm, note: e.target.value })} placeholder="z. B. Spindel gezogen, Schaum stabil" />
            </Field>
          </div>
          <div className="form-actions">
            <Button type="submit" variant="primary" icon={<Plus size={15} />} loading={readingBusy}>
              Messung speichern
            </Button>
          </div>
        </form>
        {readingsState.loading && !readingsState.data ? (
          <LoadingState label="Lade Messungen …" />
        ) : (
          <DataTable columns={readingColumns} rows={readingsState.data ?? []} rowKey={(reading) => reading.id ?? reading.measured_at} emptyText="Noch keine Gärungsmessungen erfasst." />
        )}
      </section>

      <section className="card" style={{ marginTop: 16 }}>
        <div className="card-title">
          <span>Sudprotokoll</span>
          <span className="small muted">{logs.length} Einträge</span>
        </div>
        <form onSubmit={submitLog} noValidate style={{ marginBottom: 16 }}>
          {logError ? (
            <div className="form-error-box" role="alert">
              {logError}
            </div>
          ) : null}
          <div className="form-grid">
            <Field label="Zeitpunkt">
              <input className="input" type="datetime-local" value={logForm.at} onChange={(e) => setLogForm({ ...logForm, at: e.target.value })} />
            </Field>
            <Field label="Schritt">
              <select className="input" value={logForm.step} onChange={(e) => setLogForm({ ...logForm, step: e.target.value })}>
                {Object.entries(STEP_LABELS).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Notiz" className="span-2" required>
              <textarea className="input" value={logForm.note} onChange={(e) => setLogForm({ ...logForm, note: e.target.value })} placeholder="z. B. Hopfengabe 60 min: 18 g Hallertauer" />
            </Field>
          </div>
          <div className="form-actions">
            <Button type="submit" variant="primary" icon={<Plus size={15} />} loading={logBusy}>
              Eintrag speichern
            </Button>
          </div>
        </form>
        {logs.length === 0 ? (
          <p className="small muted">Noch keine Protokolleinträge – halte Maischeplan, Hopfengaben und Beobachtungen hier fest.</p>
        ) : (
          <div>
            {logs.map((log) => (
              <div key={log.id} className="list-item">
                <div className="list-main">
                  <div className="row" style={{ gap: 8 }}>
                    <Badge tone="amber">{log.step_display ?? STEP_LABELS[log.step] ?? log.step}</Badge>
                    <span className="small muted">{formatDateTime(log.at)}</span>
                  </div>
                  <div style={{ marginTop: 4, whiteSpace: 'pre-wrap' }}>{log.note}</div>
                </div>
                <Button size="sm" variant="danger-ghost" icon={<Trash2 size={14} />} onClick={() => log.id !== undefined && setDeleteTarget({ type: 'log', id: log.id })}>
                  Löschen
                </Button>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="card" style={{ marginTop: 16 }}>
        <div className="card-title">
          <span>Abfüllung / Gebinde</span>
          <Link to={`/abfuellung?brew=${brew.id}&neu=1`} className="btn btn-secondary btn-sm">
            <Plus size={14} aria-hidden="true" /> Gebinde abfüllen
          </Link>
        </div>
        {kegs.length === 0 ? (
          <EmptyState
            icon={<Layers size={24} aria-hidden="true" />}
            title="Noch nicht abgefüllt"
            description="Sobald der Sud abgefüllt ist, erfährst du hier alle Fässer, Kegs und Flaschen mit QR-Kennung."
          />
        ) : (
          <div>
            {kegs.map((keg) => (
              <div key={keg.id} className="list-item">
                <div className="list-main">
                  <div className="list-title">
                    {keg.code} <span className="muted small">· {keg.kind_display} · {formatNumber(keg.capacity_l, 1)} l</span>
                  </div>
                  <div className="list-sub">Abgefüllt {formatDate(keg.filled_at)}</div>
                </div>
                <div className="row">
                  <Badge tone={keg.status === 'voll' ? 'green' : keg.status === 'zugestellt' ? 'amber' : 'gray'}>{keg.status_display}</Badge>
                  <Link to={`/abfuellung?q=${encodeURIComponent(keg.code)}`} className="btn btn-secondary btn-sm">
                    Details &amp; QR
                  </Link>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {editOpen && recipesState.data ? (
        <BrewFormModal
          brew={brew}
          recipes={recipesState.data}
          onClose={() => setEditOpen(false)}
          onSaved={(saved) => {
            brewState.setData(saved)
            brewState.reload()
          }}
        />
      ) : null}

      {deleteTarget ? (
        <ConfirmDialog
          title={deleteTarget.type === 'reading' ? 'Messung löschen?' : 'Protokolleintrag löschen?'}
          message="Der Eintrag wird dauerhaft aus dem Sud entfernt."
          busy={deleteBusy}
          onConfirm={() => void confirmDelete()}
          onCancel={() => setDeleteTarget(null)}
        />
      ) : null}
    </>
  )
}

export const BREW_STATUS_OPTIONS = BREW_STATUSES
