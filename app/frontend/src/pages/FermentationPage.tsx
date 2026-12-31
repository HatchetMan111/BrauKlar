import { useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { Activity, ArrowRight, Plus, Thermometer } from 'lucide-react'
import { useApi } from '../lib/hooks'
import { apiPost, errorMessage, isNetworkError } from '../lib/api'
import { addOutbox } from '../lib/offline'
import type { Brew } from '../lib/types'
import { formatNumber, formatShortDateTime, localInputToIso, nowLocalInput } from '../lib/format'
import { useToast } from '../components/Toast'
import { OutboxList } from '../components/OutboxList'
import { Badge, Button, EmptyState, ErrorState, Field, LoadingState, Modal, PageHeader } from '../components/ui'

function ReadingModal({ brew, onClose, onSaved }: { brew: Brew; onClose: () => void; onSaved: () => void }) {
  const { show } = useToast()
  const [form, setForm] = useState({ temp: '', gravity: '', ph: '', note: '', measured_at: nowLocalInput() })
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    setError(null)
    if (!form.temp && !form.gravity && !form.ph) {
      setError('Bitte mindestens Temperatur, Spindelwert oder pH-Wert eintragen.')
      return
    }
    const payload = {
      brew: brew.id,
      measured_at: localInputToIso(form.measured_at),
      temp_c: form.temp || null,
      gravity_plato: form.gravity || null,
      ph: form.ph || null,
      note: form.note,
    }
    setBusy(true)
    try {
      await apiPost('/api/fermentation-readings/', payload)
      show('Messung gespeichert.')
      onSaved()
      onClose()
    } catch (err) {
      if (isNetworkError(err)) {
        const parts = [form.temp ? `${form.temp} °C` : '', form.gravity ? `${form.gravity} °P` : ''].filter(Boolean)
        await addOutbox('/api/fermentation-readings/', payload, `Gärungsmessung ${brew.brew_number}: ${parts.join(' / ') || 'Messwert'}`)
        show('Offline gespeichert – wird automatisch synchronisiert.', 'info')
        onClose()
      } else {
        setError(errorMessage(err))
      }
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal
      title={`Messung erfassen: ${brew.brew_number}`}
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            Abbrechen
          </Button>
          <Button variant="primary" type="submit" form="reading-form" loading={busy}>
            Speichern
          </Button>
        </>
      }
    >
      <form id="reading-form" onSubmit={submit} noValidate>
        {error ? (
          <div className="form-error-box" role="alert">
            {error}
          </div>
        ) : null}
        <div className="form-grid">
          <Field label="Zeitpunkt" className="span-2">
            <input className="input" type="datetime-local" value={form.measured_at} onChange={(e) => setForm({ ...form, measured_at: e.target.value })} />
          </Field>
          <Field label="Temperatur (°C)">
            <input className="input" type="number" step="0.1" inputMode="decimal" value={form.temp} onChange={(e) => setForm({ ...form, temp: e.target.value })} placeholder="z. B. 18,5" autoFocus />
          </Field>
          <Field label="Spindelwert (°P)">
            <input className="input" type="number" step="0.01" inputMode="decimal" value={form.gravity} onChange={(e) => setForm({ ...form, gravity: e.target.value })} placeholder="z. B. 5,2" />
          </Field>
          <Field label="pH-Wert">
            <input className="input" type="number" step="0.01" inputMode="decimal" value={form.ph} onChange={(e) => setForm({ ...form, ph: e.target.value })} />
          </Field>
          <Field label="Notiz">
            <input className="input" value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} />
          </Field>
        </div>
        <p className="small muted" style={{ marginTop: 10 }}>
          Auch ohne Verbindung erfassbar: Der Eintrag landet lokal und wird automatisch übertragen, sobald der Server
          wieder erreichbar ist.
        </p>
      </form>
    </Modal>
  )
}

export default function FermentationPage() {
  const { data: brews, loading, error, reload } = useApi<Brew[]>('/api/brews/')
  const [readingFor, setReadingFor] = useState<Brew | null>(null)

  const active = (brews ?? []).filter((brew) => brew.status === 'gaert' || brew.status === 'reift')

  return (
    <>
      <PageHeader
        title="Gärüberwachung"
        subtitle="Temperatur und Spindelwert für alle Sude in Gärung und Reifung – funktioniert auch offline im Sudhaus."
        actions={
          <Link to="/sude" className="btn btn-secondary">
            Alle Sude
          </Link>
        }
      />

      <OutboxList endpointPrefix="/api/fermentation-readings/" />

      {loading && !brews ? (
        <LoadingState label="Lade Sude …" />
      ) : error && !brews ? (
        <ErrorState message={error} onRetry={reload} />
      ) : active.length === 0 ? (
        <div className="card">
          <EmptyState
            icon={<Activity size={24} aria-hidden="true" />}
            title="Kein Sud in Gärung oder Reifung"
            description="Öffne einen Sud und setze seinen Status auf „Gärung“ oder „Reifung“ – dann erscheint er hier und du kannst Messwerte erfassen."
            action={
              <Link to="/sude" className="btn btn-primary btn-sm">
                Zu den Suden
              </Link>
            }
          />
        </div>
      ) : (
        <div className="grid two-col">
          {active.map((brew) => {
            const reading = brew.latest_reading
            return (
              <section className="card" key={brew.id}>
                <div className="card-title">
                  <span>
                    {brew.brew_number} <span className="muted" style={{ fontWeight: 500 }}>· {brew.recipe_name}</span>
                  </span>
                  <Badge tone="amber">{brew.status_display}</Badge>
                </div>
                <div className="row" style={{ gap: 8, marginBottom: 12 }}>
                  <span className="small muted">
                    {brew.active_tank ? `Tank: ${brew.active_tank.tank_name}` : 'Kein Tank zugeordnet'}
                  </span>
                  {brew.og_plato ? <Badge tone="gray">Stammwürze {formatNumber(brew.og_plato, 1)} °P</Badge> : null}
                </div>

                {reading ? (
                  <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(110px, 1fr))', gap: 10, marginBottom: 14 }}>
                    <div>
                      <div className="muted small">Temperatur</div>
                      <div style={{ fontSize: 20, fontWeight: 700 }}>
                        {reading.temp_c !== null ? `${formatNumber(reading.temp_c, 1)} °C` : '–'}
                      </div>
                    </div>
                    <div>
                      <div className="muted small">Spindelwert</div>
                      <div style={{ fontSize: 20, fontWeight: 700 }}>
                        {reading.gravity_plato !== null ? `${formatNumber(reading.gravity_plato, 2)} °P` : '–'}
                      </div>
                    </div>
                    <div>
                      <div className="muted small">Letzte Messung</div>
                      <div style={{ fontSize: 14, fontWeight: 600, paddingTop: 4 }}>{formatShortDateTime(reading.measured_at)}</div>
                    </div>
                  </div>
                ) : (
                  <p className="small muted" style={{ marginBottom: 14 }}>
                    Noch keine Messung erfasst – starte mit Temperatur und Spindelwert.
                  </p>
                )}

                <div className="row">
                  <Button variant="primary" icon={<Plus size={16} />} onClick={() => setReadingFor(brew)}>
                    Messung erfassen
                  </Button>
                  <Link to={`/sude/${brew.id}`} className="btn btn-secondary">
                    Sud öffnen <ArrowRight size={15} aria-hidden="true" />
                  </Link>
                  <span className="small muted">
                    <Thermometer size={13} aria-hidden="true" style={{ verticalAlign: -2 }} /> {brew.readings_count} Messungen
                  </span>
                </div>
              </section>
            )
          })}
        </div>
      )}

      {readingFor ? (
        <ReadingModal
          brew={readingFor}
          onClose={() => setReadingFor(null)}
          onSaved={() => {
            reload()
          }}
        />
      ) : null}
    </>
  )
}
