import { useMemo, useState, type FormEvent } from 'react'
import { Download, FileText, Plus, Receipt, Search, Trash2 } from 'lucide-react'
import { useApi } from '../lib/hooks'
import { apiDelete, apiPatch, apiPost, errorMessage } from '../lib/api'
import type { AppSettings, Customer, Invoice, InvoiceLine } from '../lib/types'
import { formatDate, formatEuro, formatNumber, todayIso } from '../lib/format'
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

interface LineDraft {
  description: string
  quantity: string
  unit: string
  unit_price: string
  tax_rate: string
}

function InvoiceCreateModal({
  customers,
  defaultTax,
  onClose,
  onSaved,
}: {
  customers: Customer[]
  defaultTax: string
  onClose: () => void
  onSaved: () => void
}) {
  const { show } = useToast()
  const [form, setForm] = useState({ customer: '', issued_on: todayIso(), due_on: '', note: '' })
  const [lines, setLines] = useState<LineDraft[]>([{ description: '', quantity: '1', unit: 'Stk', unit_price: '', tax_rate: defaultTax }])
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const updateLine = (index: number, key: keyof LineDraft, value: string) => {
    setLines((current) => current.map((line, i) => (i === index ? { ...line, [key]: value } : line)))
  }

  const totals = useMemo(() => {
    let net = 0
    let tax = 0
    for (const line of lines) {
      const lineNet = (Number(line.quantity) || 0) * (Number(line.unit_price) || 0)
      net += lineNet
      tax += (lineNet * (Number(line.tax_rate) || 0)) / 100
    }
    return { net, tax, gross: net + tax }
  }, [lines])

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    setError(null)
    if (!form.customer) {
      setError('Bitte einen Kunden auswählen.')
      return
    }
    const cleanLines = lines.filter((line) => line.description.trim())
    if (cleanLines.length === 0) {
      setError('Bitte mindestens eine Position mit Beschreibung angeben.')
      return
    }
    for (const line of cleanLines) {
      if (!line.quantity || Number(line.quantity) <= 0) {
        setError('Bitte für jede Position eine Menge größer als 0 eintragen.')
        return
      }
    }
    setBusy(true)
    try {
      const invoice = await apiPost<Invoice>('/api/invoices/', {
        customer: Number(form.customer),
        issued_on: form.issued_on,
        due_on: form.due_on || null,
        note: form.note,
        lines: cleanLines.map((line) => ({
          description: line.description.trim(),
          quantity: line.quantity,
          unit: line.unit || 'Stk',
          unit_price: line.unit_price || '0',
          tax_rate: line.tax_rate || defaultTax,
        })),
      })
      show(`Rechnung ${invoice.number} erstellt.`)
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
      title="Neue Rechnung"
      onClose={onClose}
      size="lg"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            Abbrechen
          </Button>
          <Button variant="primary" type="submit" form="invoice-form" loading={busy}>
            Rechnung erstellen
          </Button>
        </>
      }
    >
      <form id="invoice-form" onSubmit={submit} noValidate>
        {error ? (
          <div className="form-error-box" role="alert">
            {error}
          </div>
        ) : null}
        <div className="form-grid">
          <Field label="Kunde" required className="span-2">
            <select className="input" value={form.customer} onChange={(e) => setForm({ ...form, customer: e.target.value })}>
              <option value="">– Kunde wählen –</option>
              {customers.map((customer) => (
                <option key={customer.id} value={customer.id}>
                  {customer.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Rechnungsdatum">
            <input className="input" type="date" value={form.issued_on} onChange={(e) => setForm({ ...form, issued_on: e.target.value })} />
          </Field>
          <Field label="Fällig am" hint="optional">
            <input className="input" type="date" value={form.due_on} onChange={(e) => setForm({ ...form, due_on: e.target.value })} />
          </Field>
          <Field label="Notiz" className="span-2">
            <input className="input" value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} />
          </Field>
        </div>

        <div className="row-between" style={{ marginTop: 18, marginBottom: 8 }}>
          <h3 style={{ fontSize: 15 }}>Positionen</h3>
          <Button
            size="sm"
            icon={<Plus size={14} />}
            onClick={() => setLines((current) => [...current, { description: '', quantity: '1', unit: 'Stk', unit_price: '', tax_rate: defaultTax }])}
          >
            Position hinzufügen
          </Button>
        </div>
        <div className="stack" style={{ gap: 8 }}>
          {lines.map((line, index) => (
            <div className="line-row" key={index}>
              <Field label="Beschreibung" required>
                <input className="input" value={line.description} onChange={(e) => updateLine(index, 'description', e.target.value)} />
              </Field>
              <Field label="Menge">
                <input className="input" type="number" step="0.01" min="0" value={line.quantity} onChange={(e) => updateLine(index, 'quantity', e.target.value)} />
              </Field>
              <Field label="Einheit">
                <input className="input" value={line.unit} onChange={(e) => updateLine(index, 'unit', e.target.value)} />
              </Field>
              <Field label="Preis (€)">
                <input className="input" type="number" step="0.01" min="0" value={line.unit_price} onChange={(e) => updateLine(index, 'unit_price', e.target.value)} />
              </Field>
              <Field label="USt. (%)">
                <input className="input" type="number" step="0.01" min="0" value={line.tax_rate} onChange={(e) => updateLine(index, 'tax_rate', e.target.value)} />
              </Field>
              <Field label="Netto">
                <input className="input" value={formatEuro((Number(line.quantity) || 0) * (Number(line.unit_price) || 0))} disabled />
              </Field>
              <div className="item-row-actions">
                <Button
                  size="sm"
                  variant="danger-ghost"
                  icon={<Trash2 size={15} />}
                  aria-label="Position entfernen"
                  onClick={() => setLines((current) => current.filter((_, i) => i !== index))}
                />
              </div>
            </div>
          ))}
        </div>
        <div className="row" style={{ justifyContent: 'flex-end', marginTop: 14, gap: 16 }}>
          <span className="small muted">Netto {formatEuro(totals.net)}</span>
          <span className="small muted">USt. {formatEuro(totals.tax)}</span>
          <strong>Brutto {formatEuro(totals.gross)}</strong>
        </div>
      </form>
    </Modal>
  )
}

function InvoiceDetailModal({
  invoice,
  onClose,
  onChanged,
}: {
  invoice: Invoice
  onClose: () => void
  onChanged: () => void
}) {
  const { show } = useToast()
  const [busy, setBusy] = useState(false)

  const setStatus = async (status: string, message: string) => {
    setBusy(true)
    try {
      await apiPatch(`/api/invoices/${invoice.id}/`, { status })
      show(message)
      onChanged()
      onClose()
    } catch (err) {
      show(errorMessage(err), 'error')
    } finally {
      setBusy(false)
    }
  }

  const lines: InvoiceLine[] = invoice.lines
  return (
    <Modal
      title={`Rechnung ${invoice.number}`}
      onClose={onClose}
      size="lg"
      footer={
        <>
          <a className="btn btn-secondary" href={`/api/invoices/${invoice.id}/pdf`} target="_blank" rel="noreferrer">
            <FileText size={15} aria-hidden="true" /> PDF öffnen
          </a>
          {invoice.status === 'offen' ? (
            <Button variant="primary" loading={busy} onClick={() => void setStatus('bezahlt', `Rechnung ${invoice.number} als bezahlt markiert.`)}>
              Als bezahlt markieren
            </Button>
          ) : null}
          {invoice.status !== 'storniert' ? (
            <Button variant="danger-ghost" loading={busy} onClick={() => void setStatus('storniert', `Rechnung ${invoice.number} storniert.`)}>
              Stornieren
            </Button>
          ) : null}
        </>
      }
    >
      <dl className="kv" style={{ marginBottom: 16 }}>
        <dt>Kunde</dt>
        <dd>{invoice.customer_name}</dd>
        <dt>Rechnungsdatum</dt>
        <dd>{formatDate(invoice.issued_on)}</dd>
        <dt>Fällig am</dt>
        <dd>{formatDate(invoice.due_on)}</dd>
        {invoice.delivery_date ? (
          <>
            <dt>Lieferung vom</dt>
            <dd>{formatDate(invoice.delivery_date)}</dd>
          </>
        ) : null}
        <dt>Status</dt>
        <dd>
          <Badge tone={invoice.status === 'bezahlt' ? 'green' : invoice.status === 'storniert' ? 'red' : 'amber'}>{invoice.status_display}</Badge>
        </dd>
        {invoice.note ? (
          <>
            <dt>Notiz</dt>
            <dd>{invoice.note}</dd>
          </>
        ) : null}
      </dl>
      <div className="table-wrap">
        <table className="table">
          <thead>
            <tr>
              <th>Beschreibung</th>
              <th className="num">Menge</th>
              <th>Einheit</th>
              <th className="num">Preis</th>
              <th className="num">USt.</th>
              <th className="num">Netto</th>
            </tr>
          </thead>
          <tbody>
            {lines.map((line, index) => (
              <tr key={line.id ?? index}>
                <td>{line.description}</td>
                <td className="num">{formatNumber(line.quantity, 2)}</td>
                <td>{line.unit}</td>
                <td className="num">{formatEuro(line.unit_price)}</td>
                <td className="num">{formatNumber(line.tax_rate, 0)} %</td>
                <td className="num">{formatEuro(line.line_net)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="row" style={{ justifyContent: 'flex-end', marginTop: 14, gap: 18 }}>
        <span className="small muted">Netto {formatEuro(invoice.net_total)}</span>
        <span className="small muted">USt. {formatEuro(invoice.tax_total)}</span>
        <strong>Brutto {formatEuro(invoice.gross_total)}</strong>
      </div>
    </Modal>
  )
}

export default function InvoicesPage() {
  const { show } = useToast()
  const { data: invoices, loading, error, reload } = useApi<Invoice[]>('/api/invoices/')
  const { data: customers } = useApi<Customer[]>('/api/customers/')
  const { data: settings } = useApi<AppSettings>('/api/settings/')
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState('alle')
  const [createOpen, setCreateOpen] = useState(false)
  const [detail, setDetail] = useState<Invoice | null>(null)
  const [deleting, setDeleting] = useState<Invoice | null>(null)
  const [deleteBusy, setDeleteBusy] = useState(false)
  const [payBusy, setPayBusy] = useState<number | null>(null)

  const defaultTax = settings?.default_tax_percent ?? '19'

  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase()
    return (invoices ?? []).filter((invoice) => {
      if (statusFilter !== 'alle' && invoice.status !== statusFilter) return false
      if (!query) return true
      return invoice.number.toLowerCase().includes(query) || invoice.customer_name.toLowerCase().includes(query)
    })
  }, [invoices, search, statusFilter])

  const pay = async (invoice: Invoice) => {
    setPayBusy(invoice.id)
    try {
      await apiPost(`/api/invoices/${invoice.id}/pay/`)
      show(`Rechnung ${invoice.number} als bezahlt markiert.`)
      reload()
    } catch (err) {
      show(errorMessage(err), 'error')
    } finally {
      setPayBusy(null)
    }
  }

  const columns: TableColumn<Invoice>[] = [
    {
      label: 'Rechnung',
      render: (invoice) => (
        <div>
          <div className="list-title">{invoice.number}</div>
          <div className="list-sub">{formatDate(invoice.issued_on)}</div>
        </div>
      ),
    },
    { label: 'Kunde', render: (invoice) => invoice.customer_name },
    { label: 'Status', render: (invoice) => <Badge tone={invoice.status === 'bezahlt' ? 'green' : invoice.status === 'storniert' ? 'red' : 'amber'}>{invoice.status_display}</Badge> },
    { label: 'Netto', className: 'num', render: (invoice) => formatEuro(invoice.net_total) },
    { label: 'Brutto', className: 'num', render: (invoice) => <strong>{formatEuro(invoice.gross_total)}</strong> },
    {
      label: 'Aktionen',
      isActions: true,
      render: (invoice) => (
        <div className="table-actions">
          <Button size="sm" variant="secondary" onClick={() => setDetail(invoice)}>
            Öffnen
          </Button>
          {invoice.status === 'offen' ? (
            <Button size="sm" variant="primary" loading={payBusy === invoice.id} onClick={() => void pay(invoice)}>
              Bezahlt
            </Button>
          ) : null}
          <a className="btn btn-ghost btn-sm" href={`/api/invoices/${invoice.id}/pdf`} target="_blank" rel="noreferrer" aria-label="PDF öffnen">
            <FileText size={15} aria-hidden="true" />
          </a>
          <Button size="sm" variant="danger-ghost" icon={<Trash2 size={14} />} onClick={() => setDeleting(invoice)} aria-label="Rechnung löschen" />
        </div>
      ),
    },
  ]

  const confirmDelete = async () => {
    if (!deleting) return
    setDeleteBusy(true)
    try {
      await apiDelete(`/api/invoices/${deleting.id}/`)
      show(`Rechnung ${deleting.number} gelöscht.`)
      setDeleting(null)
      reload()
    } catch (err) {
      show(errorMessage(err), 'error')
    } finally {
      setDeleteBusy(false)
    }
  }

  const tabs = [
    { value: 'alle', label: 'Alle' },
    { value: 'offen', label: 'Offen' },
    { value: 'bezahlt', label: 'Bezahlt' },
    { value: 'storniert', label: 'Storniert' },
  ]

  return (
    <>
      <PageHeader
        title="Rechnungen"
        subtitle="Rechnungen aus Lieferungen übernehmen oder direkt schreiben, als PDF teilen und den Zahlungseingang markieren."
        actions={
          <>
            <a className="btn btn-secondary" href="/api/invoices/?export=csv">
              <Download size={15} aria-hidden="true" /> CSV
            </a>
            <Button variant="primary" icon={<Plus size={16} />} onClick={() => setCreateOpen(true)}>
              Neue Rechnung
            </Button>
          </>
        }
      />

      {loading && !invoices ? (
        <LoadingState />
      ) : error && !invoices ? (
        <ErrorState message={error} onRetry={reload} />
      ) : (
        <div className="card">
          <div className="tabs" role="tablist" aria-label="Nach Status filtern">
            {tabs.map((tab) => (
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
              <input className="input" placeholder="Nummer oder Kunde suchen …" value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Rechnungen durchsuchen" />
            </div>
            <span className="small muted">{filtered.length} Rechnungen</span>
          </div>
          {(invoices ?? []).length === 0 ? (
            <EmptyState
              icon={<Receipt size={24} aria-hidden="true" />}
              title="Noch keine Rechnungen"
              description="Schreibe eine Rechnung direkt oder erstelle sie aus einer Lieferung. PDF und Zahlungsstatus sind inklusive."
              action={
                <Button variant="primary" icon={<Plus size={16} />} onClick={() => setCreateOpen(true)}>
                  Erste Rechnung schreiben
                </Button>
              }
            />
          ) : (
            <DataTable columns={columns} rows={filtered} rowKey={(invoice) => invoice.id} emptyText="Keine Rechnung passt zu Filter oder Suche." />
          )}
        </div>
      )}

      {createOpen ? (
        <InvoiceCreateModal
          customers={customers ?? []}
          defaultTax={defaultTax}
          onClose={() => setCreateOpen(false)}
          onSaved={reload}
        />
      ) : null}
      {detail ? <InvoiceDetailModal invoice={detail} onClose={() => setDetail(null)} onChanged={reload} /> : null}
      {deleting ? (
        <ConfirmDialog
          title="Rechnung löschen?"
          message={`Rechnung ${deleting.number} über ${formatEuro(deleting.gross_total)} wird dauerhaft gelöscht. Bezahlte Rechnungen können nicht gelöscht werden.`}
          busy={deleteBusy}
          onConfirm={() => void confirmDelete()}
          onCancel={() => setDeleting(null)}
        />
      ) : null}
    </>
  )
}
