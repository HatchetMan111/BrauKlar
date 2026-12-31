import { useState, type FormEvent } from 'react'
import { Download, FileText, Landmark, Pencil, Plus, Trash2 } from 'lucide-react'
import { useApi } from '../lib/hooks'
import { apiDelete, apiPost, apiPut, errorMessage } from '../lib/api'
import type { Brew, TaxEntry, TaxSummary } from '../lib/types'
import { currentYear, formatDate, formatEuro, formatNumber, todayIso } from '../lib/format'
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

const MONTHS = [
  'Januar', 'Februar', 'März', 'April', 'Mai', 'Juni',
  'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember',
]

const KINDS: { value: string; label: string; defaultTaxable: boolean }[] = [
  { value: 'einlagerung', label: 'Einlagerung (Zugang ins Steuerlager)', defaultTaxable: false },
  { value: 'entnahme', label: 'Entnahme (steuerpflichtig)', defaultTaxable: true },
  { value: 'ausfuhr', label: 'Ausfuhr (steuerfrei)', defaultTaxable: false },
  { value: 'vernichtung', label: 'Vernichtung / Verlust', defaultTaxable: false },
  { value: 'rueckgabe', label: 'Rückgabe', defaultTaxable: false },
  { value: 'sonstiges', label: 'Sonstiges', defaultTaxable: true },
]

function kindLabel(value: string): string {
  return KINDS.find((kind) => kind.value === value)?.label.split(' (')[0] ?? value
}

function kindTone(kind: string): string {
  if (kind === 'entnahme') return 'amber'
  if (kind === 'ausfuhr') return 'green'
  if (kind === 'einlagerung') return 'blue'
  return 'gray'
}

function TaxFormModal({
  entry,
  brews,
  onClose,
  onSaved,
}: {
  entry: TaxEntry | null
  brews: Brew[]
  onClose: () => void
  onSaved: () => void
}) {
  const { show } = useToast()
  const [form, setForm] = useState({
    booked_on: entry?.booked_on ?? todayIso(),
    kind: entry?.kind ?? 'entnahme',
    volume_l: entry?.volume_l ?? '',
    taxable: entry?.taxable ?? true,
    tax_rate: entry?.tax_rate ?? '',
    brew: entry?.brew ? String(entry.brew) : '',
    note: entry?.note ?? '',
  })
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const changeKind = (kind: string) => {
    const preset = KINDS.find((item) => item.value === kind)
    setForm((current) => ({ ...current, kind, taxable: preset ? preset.defaultTaxable : current.taxable }))
  }

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    setError(null)
    if (!form.volume_l || Number(form.volume_l) <= 0) {
      setError('Bitte eine Menge größer als 0 Litern eintragen.')
      return
    }
    setBusy(true)
    try {
      const payload = {
        booked_on: form.booked_on,
        kind: form.kind,
        volume_l: form.volume_l,
        taxable: form.taxable,
        tax_rate: form.tax_rate || null,
        brew: form.brew ? Number(form.brew) : null,
        note: form.note,
      }
      if (entry) await apiPut(`/api/tax-entries/${entry.id}/`, payload)
      else await apiPost('/api/tax-entries/', payload)
      show(entry ? 'Buchung gespeichert.' : 'Buchung angelegt.')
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
      title={entry ? 'Buchung bearbeiten' : 'Neue Biersteuerbuchung'}
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            Abbrechen
          </Button>
          <Button variant="primary" type="submit" form="tax-form" loading={busy}>
            Speichern
          </Button>
        </>
      }
    >
      <form id="tax-form" onSubmit={submit} noValidate>
        {error ? (
          <div className="form-error-box" role="alert">
            {error}
          </div>
        ) : null}
        <div className="form-grid">
          <Field label="Buchungsdatum" required>
            <input className="input" type="date" value={form.booked_on} onChange={(e) => setForm({ ...form, booked_on: e.target.value })} />
          </Field>
          <Field label="Bewegungsart" required>
            <select className="input" value={form.kind} onChange={(e) => changeKind(e.target.value)}>
              {KINDS.map((kind) => (
                <option key={kind.value} value={kind.value}>
                  {kind.label}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Menge (l)" required>
            <input className="input" type="number" step="0.01" min="0" value={form.volume_l} onChange={(e) => setForm({ ...form, volume_l: e.target.value })} autoFocus />
          </Field>
          <Field label="Steuersatz (€/hl)" hint="Leer = Satz aus den Einstellungen">
            <input className="input" type="number" step="0.01" min="0" value={form.tax_rate} onChange={(e) => setForm({ ...form, tax_rate: e.target.value })} placeholder="Standard" />
          </Field>
          <Field label="Sud (optional)">
            <select className="input" value={form.brew} onChange={(e) => setForm({ ...form, brew: e.target.value })}>
              <option value="">– kein Sud –</option>
              {brews.map((brew) => (
                <option key={brew.id} value={brew.id}>
                  {brew.brew_number} · {brew.recipe_name}
                </option>
              ))}
            </select>
          </Field>
          <label className="checkbox-row">
            <input type="checkbox" checked={form.taxable} onChange={(e) => setForm({ ...form, taxable: e.target.checked })} />
            Steuerpflichtig
          </label>
          <Field label="Notiz / Beleg" className="span-2">
            <input className="input" value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} placeholder="z. B. Lieferschein-Nr. oder Kundenname" />
          </Field>
        </div>
      </form>
    </Modal>
  )
}

export default function TaxBookPage() {
  const { show } = useToast()
  const [year, setYear] = useState(currentYear())
  const entriesState = useApi<TaxEntry[]>(`/api/tax-entries/?year=${year}`)
  const summaryState = useApi<TaxSummary>(`/api/tax/summary/?year=${year}`)
  const { data: brews } = useApi<Brew[]>('/api/brews/')
  const [formTarget, setFormTarget] = useState<TaxEntry | null | 'new'>(null)
  const [deleting, setDeleting] = useState<TaxEntry | null>(null)
  const [deleteBusy, setDeleteBusy] = useState(false)

  const reloadAll = () => {
    entriesState.reload()
    summaryState.reload()
  }

  const years = Array.from({ length: 6 }, (_, index) => currentYear() - index)
  const summary = summaryState.data
  const entries = entriesState.data ?? []

  const entryColumns: TableColumn<TaxEntry>[] = [
    { label: 'Datum', render: (entry) => formatDate(entry.booked_on) },
    { label: 'Bewegungsart', render: (entry) => <Badge tone={kindTone(entry.kind)}>{kindLabel(entry.kind)}</Badge> },
    { label: 'Menge', className: 'num', render: (entry) => `${formatNumber(entry.volume_l, 2)} l` },
    { label: 'Steuerpflichtig', render: (entry) => (entry.taxable ? 'ja' : 'nein') },
    { label: 'Satz (€/hl)', className: 'num', render: (entry) => (entry.tax_rate ? formatNumber(entry.tax_rate, 2) : 'Standard') },
    { label: 'Steuer', className: 'num', render: (entry) => formatEuro(entry.tax_eur) },
    { label: 'Sud', render: (entry) => entry.brew_number ?? <span className="muted">–</span> },
    { label: 'Notiz', render: (entry) => entry.note || <span className="muted">–</span> },
    {
      label: 'Aktionen',
      isActions: true,
      render: (entry) => (
        <div className="table-actions">
          <Button size="sm" variant="ghost" icon={<Pencil size={14} />} onClick={() => setFormTarget(entry)} aria-label="Buchung bearbeiten" />
          <Button size="sm" variant="danger-ghost" icon={<Trash2 size={14} />} onClick={() => setDeleting(entry)} aria-label="Buchung löschen" />
        </div>
      ),
    },
  ]

  const monthColumns: TableColumn<TaxSummary['months'][number]>[] = [
    { label: 'Monat', render: (month) => MONTHS[month.month - 1] },
    { label: 'Einlagerung', className: 'num', render: (month) => `${formatNumber(month.einlagerung_l, 1)} l` },
    { label: 'Steuerpflichtig', className: 'num', render: (month) => `${formatNumber(month.steuerpflichtig_l, 1)} l` },
    { label: 'Steuerfrei', className: 'num', render: (month) => `${formatNumber(month.steuerfrei_l, 1)} l` },
    { label: 'Steuer', className: 'num', render: (month) => formatEuro(month.steuer_eur) },
  ]

  const confirmDelete = async () => {
    if (!deleting) return
    setDeleteBusy(true)
    try {
      await apiDelete(`/api/tax-entries/${deleting.id}/`)
      show('Buchung gelöscht.')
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
        title="Biersteuerbuch"
        subtitle="Steuerpflichtige und steuerfreie Lagerbewegungen buchen, Monatsauswertung prüfen und als PDF/CSV exportieren."
        actions={
          <>
            <select className="input" style={{ width: 'auto' }} value={year} onChange={(e) => setYear(Number(e.target.value))} aria-label="Jahr wählen">
              {years.map((option) => (
                <option key={option} value={option}>
                  {option}
                </option>
              ))}
            </select>
            <a className="btn btn-secondary" href={`/api/tax/book.csv?year=${year}`}>
              <Download size={15} aria-hidden="true" /> CSV
            </a>
            <a className="btn btn-secondary" href={`/api/tax/book.pdf?year=${year}`} target="_blank" rel="noreferrer">
              <FileText size={15} aria-hidden="true" /> PDF
            </a>
            <Button variant="primary" icon={<Plus size={16} />} onClick={() => setFormTarget('new')}>
              Neue Buchung
            </Button>
          </>
        }
      />

      {summaryState.loading && !summary ? (
        <LoadingState label="Lade Biersteuerbuch …" />
      ) : summaryState.error && !summary ? (
        <ErrorState message={summaryState.error} onRetry={summaryState.reload} />
      ) : summary ? (
        <>
          <div className="grid stats-grid">
            <div className="stat accent">
              <span className="stat-label">
                <Landmark size={15} aria-hidden="true" /> Steuerpflichtige Menge {year}
              </span>
              <span className="stat-value">{formatNumber(summary.totals.steuerpflichtig_l, 1)} l</span>
              <span className="stat-hint">{formatNumber(summary.totals.steuerpflichtig_l / 100, 2)} hl</span>
            </div>
            <div className="stat accent">
              <span className="stat-label">Berechnete Biersteuer</span>
              <span className="stat-value">{formatEuro(summary.totals.steuer_eur)}</span>
              <span className="stat-hint">Satz {formatNumber(summary.rate, 2)} €/hl (Einstellungen)</span>
            </div>
            <div className="stat">
              <span className="stat-label">Eingelagert</span>
              <span className="stat-value">{formatNumber(summary.totals.einlagerung_l, 1)} l</span>
              <span className="stat-hint">{summary.totals.buchungen} Buchungen im Jahr</span>
            </div>
            <div className="stat">
              <span className="stat-label">Steuerfrei bewegt</span>
              <span className="stat-value">{formatNumber(summary.totals.steuerfrei_l, 1)} l</span>
              <span className="stat-hint">Ausfuhr, Vernichtung, Rückgabe</span>
            </div>
          </div>

          <section className="card" style={{ marginTop: 16 }}>
            <div className="card-title">
              <span>Monatsauswertung {year}</span>
              <span className="small muted">Grundlage für die Biersteuer-Erklärung</span>
            </div>
            <DataTable columns={monthColumns} rows={summary.months} rowKey={(month) => month.month} />
          </section>
        </>
      ) : null}

      <section className="card" style={{ marginTop: 16 }}>
        <div className="card-title">
          <span>Buchungen {year}</span>
          <span className="small muted">{entries.length} Einträge</span>
        </div>
        {entriesState.loading && !entriesState.data ? (
          <LoadingState label="Lade Buchungen …" />
        ) : entries.length === 0 ? (
          <EmptyState
            icon={<Landmark size={24} aria-hidden="true" />}
            title={`Noch keine Buchungen für ${year}`}
            description="Buche Einlagerungen, Entnahmen, Ausfuhren und Vernichtungen. Die Monatsauswertung und der PDF-Export entstehen automatisch daraus."
            action={
              <Button variant="primary" icon={<Plus size={16} />} onClick={() => setFormTarget('new')}>
                Erste Buchung anlegen
              </Button>
            }
          />
        ) : (
          <DataTable columns={entryColumns} rows={entries} rowKey={(entry) => entry.id} />
        )}
        <p className="small muted" style={{ marginTop: 12 }}>
          Hinweis: Diese Auswertung ist eine betriebliche Hilfe und ersetzt weder die amtlichen Vordrucke noch eine
          steuerliche Beratung. Bitte Steuersatz (inkl. möglicher Kleinbrauerei-Staffelung) und Buchungen vor der
          Abgabe prüfen.
        </p>
      </section>

      {formTarget ? (
        <TaxFormModal
          entry={formTarget === 'new' ? null : formTarget}
          brews={brews ?? []}
          onClose={() => setFormTarget(null)}
          onSaved={reloadAll}
        />
      ) : null}
      {deleting ? (
        <ConfirmDialog
          title="Buchung löschen?"
          message={`Die Buchung vom ${formatDate(deleting.booked_on)} (${formatNumber(deleting.volume_l, 2)} l) wird dauerhaft aus dem Biersteuerbuch entfernt.`}
          busy={deleteBusy}
          onConfirm={() => void confirmDelete()}
          onCancel={() => setDeleting(null)}
        />
      ) : null}
    </>
  )
}
