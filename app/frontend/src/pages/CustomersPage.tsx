import { useMemo, useState, type FormEvent } from 'react'
import { Pencil, Plus, Search, Trash2, Users } from 'lucide-react'
import { useApi } from '../lib/hooks'
import { apiDelete, apiPost, apiPut, errorMessage } from '../lib/api'
import type { Customer } from '../lib/types'
import { useToast } from '../components/Toast'
import {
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

function CustomerFormModal({ customer, onClose, onSaved }: { customer: Customer | null; onClose: () => void; onSaved: () => void }) {
  const { show } = useToast()
  const [form, setForm] = useState({
    name: customer?.name ?? '',
    contact_person: customer?.contact_person ?? '',
    street: customer?.street ?? '',
    zip_code: customer?.zip_code ?? '',
    city: customer?.city ?? '',
    email: customer?.email ?? '',
    phone: customer?.phone ?? '',
    notes: customer?.notes ?? '',
  })
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    setError(null)
    if (!form.name.trim()) {
      setError('Bitte einen Namen für den Kunden eingeben.')
      return
    }
    setBusy(true)
    try {
      const payload = { ...form, name: form.name.trim() }
      if (customer) await apiPut(`/api/customers/${customer.id}/`, payload)
      else await apiPost('/api/customers/', payload)
      show(customer ? 'Kunde gespeichert.' : 'Kunde angelegt.')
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
      title={customer ? `Kunde bearbeiten: ${customer.name}` : 'Neuer Kunde'}
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            Abbrechen
          </Button>
          <Button variant="primary" type="submit" form="customer-form" loading={busy}>
            Speichern
          </Button>
        </>
      }
    >
      <form id="customer-form" onSubmit={submit} noValidate>
        {error ? (
          <div className="form-error-box" role="alert">
            {error}
          </div>
        ) : null}
        <div className="form-grid">
          <Field label="Name" required className="span-2">
            <input className="input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} autoFocus />
          </Field>
          <Field label="Ansprechpartner">
            <input className="input" value={form.contact_person} onChange={(e) => setForm({ ...form, contact_person: e.target.value })} />
          </Field>
          <Field label="Telefon">
            <input className="input" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
          </Field>
          <Field label="Straße" className="span-2">
            <input className="input" value={form.street} onChange={(e) => setForm({ ...form, street: e.target.value })} />
          </Field>
          <Field label="PLZ">
            <input className="input" value={form.zip_code} onChange={(e) => setForm({ ...form, zip_code: e.target.value })} />
          </Field>
          <Field label="Ort">
            <input className="input" value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} />
          </Field>
          <Field label="E-Mail">
            <input className="input" type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
          </Field>
          <Field label="Notizen" className="span-2">
            <textarea className="input" value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
          </Field>
        </div>
      </form>
    </Modal>
  )
}

export default function CustomersPage() {
  const { show } = useToast()
  const { data: customers, loading, error, reload } = useApi<Customer[]>('/api/customers/')
  const [search, setSearch] = useState('')
  const [editing, setEditing] = useState<Customer | null | 'new'>(null)
  const [deleting, setDeleting] = useState<Customer | null>(null)
  const [deleteBusy, setDeleteBusy] = useState(false)

  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase()
    return (customers ?? []).filter((customer) => {
      if (!query) return true
      return (
        customer.name.toLowerCase().includes(query) ||
        customer.city.toLowerCase().includes(query) ||
        customer.contact_person.toLowerCase().includes(query)
      )
    })
  }, [customers, search])

  const columns: TableColumn<Customer>[] = [
    {
      label: 'Kunde',
      render: (customer) => (
        <div>
          <div className="list-title">{customer.name}</div>
          <div className="list-sub">{customer.contact_person || '–'}</div>
        </div>
      ),
    },
    {
      label: 'Adresse',
      render: (customer) => (
        <span className="small">
          {[customer.street, [customer.zip_code, customer.city].filter(Boolean).join(' ')].filter(Boolean).join(', ') || '–'}
        </span>
      ),
    },
    {
      label: 'Kontakt',
      render: (customer) => (
        <span className="small">
          {[customer.phone, customer.email].filter(Boolean).join(' · ') || '–'}
        </span>
      ),
    },
    {
      label: 'Aktionen',
      isActions: true,
      render: (customer) => (
        <div className="table-actions">
          <Button size="sm" variant="secondary" icon={<Pencil size={14} />} onClick={() => setEditing(customer)}>
            Bearbeiten
          </Button>
          <Button size="sm" variant="danger-ghost" icon={<Trash2 size={14} />} onClick={() => setDeleting(customer)}>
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
      await apiDelete(`/api/customers/${deleting.id}/`)
      show(`Kunde „${deleting.name}“ gelöscht.`)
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
        title="Kunden"
        subtitle="Gasthäuser, Läden und Abnehmer mit Adresse und Kontakt – Grundlage für Lieferungen und Rechnungen."
        actions={
          <Button variant="primary" icon={<Plus size={16} />} onClick={() => setEditing('new')}>
            Neuer Kunde
          </Button>
        }
      />

      {loading && !customers ? (
        <LoadingState />
      ) : error && !customers ? (
        <ErrorState message={error} onRetry={reload} />
      ) : (
        <div className="card">
          <div className="toolbar">
            <div className="search-box">
              <Search size={16} aria-hidden="true" />
              <input className="input" placeholder="Name, Ort oder Ansprechpartner suchen …" value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Kunden durchsuchen" />
            </div>
            <span className="small muted">{filtered.length} Kunden</span>
          </div>
          {(customers ?? []).length === 0 ? (
            <EmptyState
              icon={<Users size={24} aria-hidden="true" />}
              title="Noch keine Kunden"
              description="Lege deinen ersten Abnehmer an – danach kannst du Lieferungen erfassen und Rechnungen daraus erstellen."
              action={
                <Button variant="primary" icon={<Plus size={16} />} onClick={() => setEditing('new')}>
                  Ersten Kunden anlegen
                </Button>
              }
            />
          ) : (
            <DataTable columns={columns} rows={filtered} rowKey={(customer) => customer.id} emptyText="Kein Kunde passt zur Suche." />
          )}
        </div>
      )}

      {editing ? (
        <CustomerFormModal customer={editing === 'new' ? null : editing} onClose={() => setEditing(null)} onSaved={reload} />
      ) : null}
      {deleting ? (
        <ConfirmDialog
          title="Kunde löschen?"
          message={`„${deleting.name}“ wird dauerhaft gelöscht. Kunden mit Lieferungen oder Rechnungen können nicht gelöscht werden.`}
          busy={deleteBusy}
          onConfirm={() => void confirmDelete()}
          onCancel={() => setDeleting(null)}
        />
      ) : null}
    </>
  )
}
