import { useMemo, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { Pencil, Plus, Receipt, Search, Trash2, Truck } from 'lucide-react'
import { useApi } from '../lib/hooks'
import { apiDelete, apiPost, apiPut, errorMessage } from '../lib/api'
import type { AppSettings, Customer, Delivery, Keg } from '../lib/types'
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

interface ItemDraft {
  keg: string
  description: string
  quantity: string
  unit: string
  unit_price: string
  tax_rate: string
}

const EMPTY_ITEM: ItemDraft = { keg: '', description: '', quantity: '1', unit: 'Keg', unit_price: '', tax_rate: '19' }

function DeliveryFormModal({
  delivery,
  customers,
  kegs,
  defaultTax,
  onClose,
  onSaved,
}: {
  delivery: Delivery | null
  customers: Customer[]
  kegs: Keg[]
  defaultTax: string
  onClose: () => void
  onSaved: () => void
}) {
  const { show } = useToast()
  const [form, setForm] = useState({
    customer: delivery ? String(delivery.customer) : '',
    delivered_on: delivery?.delivered_on ?? todayIso(),
    status: delivery?.status ?? 'geplant',
    note: delivery?.note ?? '',
  })
  const [items, setItems] = useState<ItemDraft[]>(
    delivery?.items.map((item) => ({
      keg: item.keg ? String(item.keg) : '',
      description: item.description,
      quantity: item.quantity,
      unit: item.unit,
      unit_price: item.unit_price,
      tax_rate: item.tax_rate,
    })) ?? [{ ...EMPTY_ITEM, tax_rate: defaultTax }],
  )
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const updateItem = (index: number, key: keyof ItemDraft, value: string) => {
    setItems((current) => current.map((item, i) => (i === index ? { ...item, [key]: value } : item)))
  }

  const chooseKeg = (index: number, kegId: string) => {
    const keg = kegs.find((entry) => String(entry.id) === kegId)
    setItems((current) =>
      current.map((item, i) => {
        if (i !== index) return item
        if (!keg) return { ...item, keg: '' }
        return {
          ...item,
          keg: kegId,
          description: `${keg.kind_display} ${keg.recipe_name} ${formatNumber(keg.capacity_l, 1)} l`,
          unit: keg.kind_display,
          quantity: item.quantity || '1',
        }
      }),
    )
  }

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    setError(null)
    if (!form.customer) {
      setError('Bitte einen Kunden auswählen.')
      return
    }
    const cleanItems = items.filter((item) => item.description.trim())
    if (cleanItems.length === 0) {
      setError('Bitte mindestens eine Position mit Beschreibung angeben.')
      return
    }
    for (const item of cleanItems) {
      if (!item.quantity || Number(item.quantity) <= 0) {
        setError(`Bitte für „${item.description}“ eine Menge größer als 0 eintragen.`)
        return
      }
    }
    setBusy(true)
    try {
      const payload = {
        customer: Number(form.customer),
        delivered_on: form.delivered_on,
        status: form.status,
        note: form.note,
        items: cleanItems.map((item) => ({
          keg: item.keg ? Number(item.keg) : null,
          description: item.description.trim(),
          quantity: item.quantity,
          unit: item.unit || 'Stk',
          unit_price: item.unit_price || '0',
          tax_rate: item.tax_rate || defaultTax,
        })),
      }
      if (delivery) await apiPut(`/api/deliveries/${delivery.id}/`, payload)
      else await apiPost('/api/deliveries/', payload)
      show(delivery ? 'Lieferung gespeichert.' : 'Lieferung angelegt.')
      onSaved()
      onClose()
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  const total = items.reduce((sum, item) => sum + Number(item.quantity || 0) * Number(item.unit_price || 0), 0)

  return (
    <Modal
      title={delivery ? 'Lieferung bearbeiten' : 'Neue Lieferung'}
      onClose={onClose}
      size="lg"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            Abbrechen
          </Button>
          <Button variant="primary" type="submit" form="delivery-form" loading={busy}>
            Speichern
          </Button>
        </>
      }
    >
      <form id="delivery-form" onSubmit={submit} noValidate>
        {error ? (
          <div className="form-error-box" role="alert">
            {error}
          </div>
        ) : null}
        <div className="form-grid">
          <Field label="Kunde" required>
            <select className="input" value={form.customer} onChange={(e) => setForm({ ...form, customer: e.target.value })}>
              <option value="">– Kunde wählen –</option>
              {customers.map((customer) => (
                <option key={customer.id} value={customer.id}>
                  {customer.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Lieferdatum">
            <input className="input" type="date" value={form.delivered_on} onChange={(e) => setForm({ ...form, delivered_on: e.target.value })} />
          </Field>
          <Field label="Status">
            <select className="input" value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}>
              <option value="geplant">Geplant</option>
              <option value="geliefert">Geliefert</option>
            </select>
          </Field>
          <Field label="Notiz" className="span-2">
            <input className="input" value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} />
          </Field>
        </div>

        <div className="row-between" style={{ marginTop: 18, marginBottom: 8 }}>
          <h3 style={{ fontSize: 15 }}>Positionen</h3>
          <Button size="sm" icon={<Plus size={14} />} onClick={() => setItems((current) => [...current, { ...EMPTY_ITEM, tax_rate: defaultTax }])}>
            Position hinzufügen
          </Button>
        </div>
        <div className="stack" style={{ gap: 8 }}>
          {items.map((item, index) => (
            <div className="line-row" key={index}>
              <Field label="Gebinde (optional)">
                <select className="input" value={item.keg} onChange={(e) => chooseKeg(index, e.target.value)}>
                  <option value="">– ohne –</option>
                  {kegs
                    .filter((keg) => keg.status === 'voll' || String(keg.id) === item.keg)
                    .map((keg) => (
                      <option key={keg.id} value={keg.id}>
                        {keg.code} · {keg.recipe_name}
                      </option>
                    ))}
                </select>
              </Field>
              <Field label="Beschreibung" required>
                <input className="input" value={item.description} onChange={(e) => updateItem(index, 'description', e.target.value)} />
              </Field>
              <Field label="Menge">
                <input className="input" type="number" step="0.01" min="0" value={item.quantity} onChange={(e) => updateItem(index, 'quantity', e.target.value)} />
              </Field>
              <Field label="Einheit">
                <input className="input" value={item.unit} onChange={(e) => updateItem(index, 'unit', e.target.value)} />
              </Field>
              <Field label="Preis (€)">
                <input className="input" type="number" step="0.01" min="0" value={item.unit_price} onChange={(e) => updateItem(index, 'unit_price', e.target.value)} />
              </Field>
              <Field label="USt. (%)">
                <input className="input" type="number" step="0.01" min="0" value={item.tax_rate} onChange={(e) => updateItem(index, 'tax_rate', e.target.value)} />
              </Field>
              <div className="item-row-actions">
                <Button
                  size="sm"
                  variant="danger-ghost"
                  icon={<Trash2 size={15} />}
                  aria-label="Position entfernen"
                  onClick={() => setItems((current) => current.filter((_, i) => i !== index))}
                />
              </div>
            </div>
          ))}
        </div>
        <p className="small muted" style={{ marginTop: 10 }}>
          Positionssumme netto: <strong>{formatEuro(total)}</strong> · Bei Status „Geliefert“ werden zugeordnete volle
          Gebinde automatisch auf „Zugestellt“ gesetzt.
        </p>
      </form>
    </Modal>
  )
}

export default function DeliveriesPage() {
  const { show } = useToast()
  const { data: deliveries, loading, error, reload } = useApi<Delivery[]>('/api/deliveries/')
  const { data: customers } = useApi<Customer[]>('/api/customers/')
  const { data: kegs } = useApi<Keg[]>('/api/kegs/')
  const { data: settings } = useApi<AppSettings>('/api/settings/')
  const [search, setSearch] = useState('')
  const [editing, setEditing] = useState<Delivery | null | 'new'>(null)
  const [deleting, setDeleting] = useState<Delivery | null>(null)
  const [deleteBusy, setDeleteBusy] = useState(false)
  const [invoiceBusy, setInvoiceBusy] = useState<number | null>(null)

  const defaultTax = settings?.default_tax_percent ?? '19'

  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase()
    return (deliveries ?? []).filter((delivery) => {
      if (!query) return true
      return (
        delivery.customer_name.toLowerCase().includes(query) ||
        delivery.items.some((item) => item.description.toLowerCase().includes(query))
      )
    })
  }, [deliveries, search])

  const createInvoice = async (delivery: Delivery) => {
    setInvoiceBusy(delivery.id)
    try {
      const invoice = await apiPost<{ id: number; number: string }>(`/api/deliveries/${delivery.id}/invoice/`)
      show(`Rechnung ${invoice.number} erstellt.`)
      reload()
    } catch (err) {
      show(errorMessage(err), 'error')
    } finally {
      setInvoiceBusy(null)
    }
  }

  const columns: TableColumn<Delivery>[] = [
    {
      label: 'Lieferung',
      render: (delivery) => (
        <div>
          <div className="list-title">{formatDate(delivery.delivered_on)}</div>
          <div className="list-sub">{delivery.customer_name}</div>
        </div>
      ),
    },
    {
      label: 'Positionen',
      render: (delivery) => (
        <span className="small">
          {delivery.items.map((item) => `${formatNumber(item.quantity, 0)} × ${item.description}`).join(', ') || '–'}
        </span>
      ),
    },
    { label: 'Status', render: (delivery) => <Badge tone={delivery.status === 'geliefert' ? 'green' : 'blue'}>{delivery.status_display}</Badge> },
    {
      label: 'Rechnung',
      render: (delivery) =>
        delivery.invoices.length === 0 ? (
          <span className="muted small">noch keine</span>
        ) : (
          <div className="row" style={{ gap: 4 }}>
            {delivery.invoices.map((invoice) => (
              <Badge key={invoice.id} tone={invoice.status === 'bezahlt' ? 'green' : invoice.status === 'storniert' ? 'red' : 'amber'}>
                {invoice.number}
              </Badge>
            ))}
          </div>
        ),
    },
    {
      label: 'Aktionen',
      isActions: true,
      render: (delivery) => (
        <div className="table-actions">
          {delivery.invoices.length === 0 && delivery.items.length > 0 ? (
            <Button size="sm" variant="primary" icon={<Receipt size={14} />} loading={invoiceBusy === delivery.id} onClick={() => void createInvoice(delivery)}>
              Rechnung
            </Button>
          ) : null}
          <Button size="sm" variant="secondary" icon={<Pencil size={14} />} onClick={() => setEditing(delivery)}>
            Bearbeiten
          </Button>
          <Button size="sm" variant="danger-ghost" icon={<Trash2 size={14} />} onClick={() => setDeleting(delivery)}>
            Löschen
          </Button>
        </div>
      ),
    },
  ]

  const confirmDelete = async () => {
    if (!deleting) return
    setDeleteBusy(true)
    try {
      await apiDelete(`/api/deliveries/${deleting.id}/`)
      show('Lieferung gelöscht.')
      setDeleting(null)
      reload()
    } catch (err) {
      show(errorMessage(err), 'error')
    } finally {
      setDeleteBusy(false)
    }
  }

  return (
    <>
      <PageHeader
        title="Lieferungen"
        subtitle="Was ging wann an wen? Ordne Gebinde zu und erstelle mit einem Klick die passende Rechnung."
        actions={
          <Button variant="primary" icon={<Plus size={16} />} onClick={() => setEditing('new')}>
            Neue Lieferung
          </Button>
        }
      />

      {loading && !deliveries ? (
        <LoadingState />
      ) : error && !deliveries ? (
        <ErrorState message={error} onRetry={reload} />
      ) : (
        <div className="card">
          <div className="toolbar">
            <div className="search-box">
              <Search size={16} aria-hidden="true" />
              <input className="input" placeholder="Kunde oder Position suchen …" value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Lieferungen durchsuchen" />
            </div>
            <span className="small muted">{filtered.length} Lieferungen</span>
          </div>
          {(deliveries ?? []).length === 0 ? (
            <EmptyState
              icon={<Truck size={24} aria-hidden="true" />}
              title="Noch keine Lieferungen"
              description="Erfasse deine erste Lieferung: Kunde wählen, Gebinde oder Positionen zuordnen – die Rechnung entsteht daraus in einem Klick."
              action={
                <Button variant="primary" icon={<Plus size={16} />} onClick={() => setEditing('new')}>
                  Erste Lieferung anlegen
                </Button>
              }
            />
          ) : (
            <DataTable columns={columns} rows={filtered} rowKey={(delivery) => delivery.id} emptyText="Keine Lieferung passt zur Suche." />
          )}
          <p className="small muted" style={{ marginTop: 12 }}>
            Rechnungen findest du unter <Link to="/rechnungen">Rechnungen</Link>.
          </p>
        </div>
      )}

      {editing ? (
        <DeliveryFormModal
          delivery={editing === 'new' ? null : editing}
          customers={customers ?? []}
          kegs={kegs ?? []}
          defaultTax={defaultTax}
          onClose={() => setEditing(null)}
          onSaved={reload}
        />
      ) : null}
      {deleting ? (
        <ConfirmDialog
          title="Lieferung löschen?"
          message={`Die Lieferung an ${deleting.customer_name} vom ${formatDate(deleting.delivered_on)} inklusive Positionen wird gelöscht. Bereits erstellte Rechnungen bleiben erhalten.`}
          busy={deleteBusy}
          onConfirm={() => void confirmDelete()}
          onCancel={() => setDeleting(null)}
        />
      ) : null}
    </>
  )
}
