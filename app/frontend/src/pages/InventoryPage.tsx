import { useMemo, useState, type FormEvent } from 'react'
import { Download, PackagePlus, Pencil, Plus, Search, Trash2, Wheat } from 'lucide-react'
import { useApi } from '../lib/hooks'
import { apiDelete, apiPost, apiPut, errorMessage } from '../lib/api'
import type { Brew, InventoryItem, StockMovement } from '../lib/types'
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

const CATEGORIES: Record<string, string> = { malz: 'Malz', hopfen: 'Hopfen', hefe: 'Hefe', sonstiges: 'Sonstiges' }
const UNITS = ['kg', 'g', 'l', 'Stk']
const MOVEMENT_KINDS: Record<string, string> = { zugang: 'Zugang', entnahme: 'Entnahme', korrektur: 'Korrektur' }

function ItemFormModal({ item, onClose, onSaved }: { item: InventoryItem | null; onClose: () => void; onSaved: () => void }) {
  const { show } = useToast()
  const [form, setForm] = useState({
    name: item?.name ?? '',
    category: item?.category ?? 'malz',
    unit: item?.unit ?? 'kg',
    reorder_level: item?.reorder_level ?? '0',
    supplier: item?.supplier ?? '',
    notes: item?.notes ?? '',
    stock_quantity: '',
  })
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    setError(null)
    if (!form.name.trim()) {
      setError('Bitte eine Bezeichnung eingeben.')
      return
    }
    setBusy(true)
    try {
      if (item) {
        await apiPut(`/api/inventory-items/${item.id}/`, {
          name: form.name.trim(),
          category: form.category,
          unit: form.unit,
          reorder_level: form.reorder_level || '0',
          supplier: form.supplier,
          notes: form.notes,
        })
        show('Rohstoff gespeichert.')
      } else {
        await apiPost('/api/inventory-items/', {
          name: form.name.trim(),
          category: form.category,
          unit: form.unit,
          reorder_level: form.reorder_level || '0',
          supplier: form.supplier,
          notes: form.notes,
          stock_quantity: form.stock_quantity || '0',
        })
        show('Rohstoff angelegt.')
      }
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
      title={item ? `Rohstoff bearbeiten: ${item.name}` : 'Neuer Rohstoff'}
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            Abbrechen
          </Button>
          <Button variant="primary" type="submit" form="item-form" loading={busy}>
            Speichern
          </Button>
        </>
      }
    >
      <form id="item-form" onSubmit={submit} noValidate>
        {error ? (
          <div className="form-error-box" role="alert">
            {error}
          </div>
        ) : null}
        <div className="form-grid">
          <Field label="Bezeichnung" required className="span-2">
            <input className="input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} autoFocus />
          </Field>
          <Field label="Kategorie">
            <select className="input" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>
              {Object.entries(CATEGORIES).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Einheit">
            <select className="input" value={form.unit} onChange={(e) => setForm({ ...form, unit: e.target.value })}>
              {UNITS.map((unit) => (
                <option key={unit} value={unit}>
                  {unit}
                </option>
              ))}
            </select>
          </Field>
          {!item ? (
            <Field label="Anfangsbestand" hint="Wird als Zugang gebucht">
              <input className="input" type="number" step="0.001" min="0" value={form.stock_quantity} onChange={(e) => setForm({ ...form, stock_quantity: e.target.value })} placeholder="0" />
            </Field>
          ) : (
            <Field label="Bestand">
              <input className="input" value={`${formatNumber(item.stock_quantity, 3)} ${item.unit}`} disabled />
            </Field>
          )}
          <Field label="Meldebestand" hint="Warnung ab diesem Bestand (0 = aus)">
            <input className="input" type="number" step="0.001" min="0" value={form.reorder_level} onChange={(e) => setForm({ ...form, reorder_level: e.target.value })} />
          </Field>
          <Field label="Lieferant" className="span-2">
            <input className="input" value={form.supplier} onChange={(e) => setForm({ ...form, supplier: e.target.value })} />
          </Field>
          <Field label="Notizen" className="span-2">
            <textarea className="input" value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
          </Field>
        </div>
        {item ? <p className="small muted" style={{ marginTop: 10 }}>Den Bestand änderst du über „Buchen“ (Zugang, Entnahme, Korrektur) – so bleibt das Bestandsbuch nachvollziehbar.</p> : null}
      </form>
    </Modal>
  )
}

function PurchaseModal({ item, onClose, onSaved }: { item: InventoryItem | null; onClose: () => void; onSaved: () => void }) {
  const { show } = useToast()
  const { data: items } = useApi<InventoryItem[]>('/api/inventory-items/')
  const [form, setForm] = useState({
    item: item ? String(item.id) : '',
    purchased_on: todayIso(),
    quantity: '',
    unit_price: '',
    supplier: item?.supplier ?? '',
    lot_number: '',
    best_before: '',
    note: '',
  })
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const selected = (items ?? []).find((entry) => String(entry.id) === form.item)

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    setError(null)
    if (!form.item) {
      setError('Bitte einen Rohstoff auswählen.')
      return
    }
    if (!form.quantity || Number(form.quantity) <= 0) {
      setError('Bitte eine Einkaufsmenge größer als 0 eintragen.')
      return
    }
    setBusy(true)
    try {
      await apiPost('/api/purchases/', {
        item: Number(form.item),
        purchased_on: form.purchased_on,
        quantity: form.quantity,
        unit_price: form.unit_price || null,
        supplier: form.supplier,
        lot_number: form.lot_number,
        best_before: form.best_before || null,
        note: form.note,
      })
      show('Einkauf gebucht – Bestand wurde erhöht.')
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
      title="Einkauf erfassen"
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            Abbrechen
          </Button>
          <Button variant="primary" type="submit" form="purchase-form" loading={busy} icon={<PackagePlus size={15} />}>
            Einkauf buchen
          </Button>
        </>
      }
    >
      <form id="purchase-form" onSubmit={submit} noValidate>
        {error ? (
          <div className="form-error-box" role="alert">
            {error}
          </div>
        ) : null}
        <div className="form-grid">
          <Field label="Rohstoff" required className="span-2">
            <select className="input" value={form.item} onChange={(e) => setForm({ ...form, item: e.target.value })}>
              <option value="">– wählen –</option>
              {(items ?? []).map((entry) => (
                <option key={entry.id} value={entry.id}>
                  {entry.name} ({entry.unit})
                </option>
              ))}
            </select>
          </Field>
          <Field label="Einkaufsdatum">
            <input className="input" type="date" value={form.purchased_on} onChange={(e) => setForm({ ...form, purchased_on: e.target.value })} />
          </Field>
          <Field label={`Menge${selected ? ` (${selected.unit})` : ''}`} required>
            <input className="input" type="number" step="0.001" min="0" value={form.quantity} onChange={(e) => setForm({ ...form, quantity: e.target.value })} autoFocus />
          </Field>
          <Field label="Preis gesamt (€)">
            <input className="input" type="number" step="0.01" min="0" value={form.unit_price} onChange={(e) => setForm({ ...form, unit_price: e.target.value })} />
          </Field>
          <Field label="Lieferant">
            <input className="input" value={form.supplier} onChange={(e) => setForm({ ...form, supplier: e.target.value })} />
          </Field>
          <Field label="Charge / Los">
            <input className="input" value={form.lot_number} onChange={(e) => setForm({ ...form, lot_number: e.target.value })} />
          </Field>
          <Field label="Mindestens haltbar bis">
            <input className="input" type="date" value={form.best_before} onChange={(e) => setForm({ ...form, best_before: e.target.value })} />
          </Field>
          <Field label="Notiz" className="span-2">
            <input className="input" value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} />
          </Field>
        </div>
      </form>
    </Modal>
  )
}

function MovementModal({
  item,
  kind: initialKind,
  onClose,
  onSaved,
}: {
  item: InventoryItem | null
  kind: 'zugang' | 'entnahme' | 'korrektur'
  onClose: () => void
  onSaved: () => void
}) {
  const { show } = useToast()
  const { data: items } = useApi<InventoryItem[]>('/api/inventory-items/')
  const { data: brews } = useApi<Brew[]>('/api/brews/')
  const [form, setForm] = useState<{
    item: string
    kind: 'zugang' | 'entnahme' | 'korrektur'
    quantity: string
    moved_on: string
    brew: string
    note: string
  }>({
    item: item ? String(item.id) : '',
    kind: initialKind,
    quantity: '',
    moved_on: todayIso(),
    brew: '',
    note: '',
  })
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const selected = (items ?? []).find((entry) => String(entry.id) === form.item)

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    setError(null)
    if (!form.item) {
      setError('Bitte einen Rohstoff auswählen.')
      return
    }
    if (!form.quantity || Number(form.quantity) === 0) {
      setError('Bitte eine Menge ungleich 0 eintragen.')
      return
    }
    setBusy(true)
    try {
      await apiPost('/api/stock-movements/', {
        item: Number(form.item),
        kind: form.kind,
        quantity: form.quantity,
        moved_on: form.moved_on,
        brew: form.brew ? Number(form.brew) : null,
        note: form.note,
      })
      show('Bestandsbewegung gebucht.')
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
      title="Bestand buchen"
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            Abbrechen
          </Button>
          <Button variant="primary" type="submit" form="movement-form" loading={busy}>
            Buchen
          </Button>
        </>
      }
    >
      <form id="movement-form" onSubmit={submit} noValidate>
        {error ? (
          <div className="form-error-box" role="alert">
            {error}
          </div>
        ) : null}
        <div className="form-grid">
          <Field label="Rohstoff" required className="span-2">
            <select className="input" value={form.item} onChange={(e) => setForm({ ...form, item: e.target.value })}>
              <option value="">– wählen –</option>
              {(items ?? []).map((entry) => (
                <option key={entry.id} value={entry.id}>
                  {entry.name} – Bestand {formatNumber(entry.stock_quantity, 2)} {entry.unit}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Art">
            <select
              className="input"
              value={form.kind}
              onChange={(e) => setForm({ ...form, kind: e.target.value as 'zugang' | 'entnahme' | 'korrektur' })}
            >
              {Object.entries(MOVEMENT_KINDS).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </Field>
          <Field
            label={`Menge${selected ? ` (${selected.unit})` : ''}`}
            required
            hint={form.kind === 'korrektur' ? 'Negativ = Abgang, positiv = Zugang' : form.kind === 'entnahme' ? 'Wird vom Bestand abgezogen' : 'Wird dem Bestand hinzugefügt'}
          >
            <input className="input" type="number" step="0.001" value={form.quantity} onChange={(e) => setForm({ ...form, quantity: e.target.value })} autoFocus />
          </Field>
          <Field label="Datum">
            <input className="input" type="date" value={form.moved_on} onChange={(e) => setForm({ ...form, moved_on: e.target.value })} />
          </Field>
          <Field label="Für Sud (optional)">
            <select className="input" value={form.brew} onChange={(e) => setForm({ ...form, brew: e.target.value })}>
              <option value="">– kein Sud –</option>
              {(brews ?? []).map((brew) => (
                <option key={brew.id} value={brew.id}>
                  {brew.brew_number} · {brew.recipe_name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Notiz" className="span-2">
            <input className="input" value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} />
          </Field>
        </div>
      </form>
    </Modal>
  )
}

export default function InventoryPage() {
  const { show } = useToast()
  const { data: items, loading, error, reload } = useApi<InventoryItem[]>('/api/inventory-items/')
  const { data: movements, reload: reloadMovements } = useApi<StockMovement[]>('/api/stock-movements/')
  const [search, setSearch] = useState('')
  const [lowOnly, setLowOnly] = useState(false)
  const [itemForm, setItemForm] = useState<InventoryItem | null | 'new'>(null)
  const [purchaseFor, setPurchaseFor] = useState<InventoryItem | null | 'any'>(null)
  const [movementFor, setMovementFor] = useState<{ item: InventoryItem | null; kind: 'zugang' | 'entnahme' | 'korrektur' } | null>(null)
  const [deleting, setDeleting] = useState<InventoryItem | null>(null)
  const [deleteBusy, setDeleteBusy] = useState(false)

  const filtered = useMemo(() => {
    const list = items ?? []
    const query = search.trim().toLowerCase()
    return list.filter((item) => {
      if (lowOnly && !item.low_stock) return false
      if (!query) return true
      return (
        item.name.toLowerCase().includes(query) ||
        item.category_display.toLowerCase().includes(query) ||
        item.supplier.toLowerCase().includes(query)
      )
    })
  }, [items, search, lowOnly])

  const reloadAll = () => {
    reload()
    reloadMovements()
  }

  const columns: TableColumn<InventoryItem>[] = [
    {
      label: 'Rohstoff',
      render: (item) => (
        <div>
          <div className="list-title">{item.name}</div>
          <div className="list-sub">
            {item.category_display}
            {item.supplier ? ` · ${item.supplier}` : ''}
          </div>
        </div>
      ),
    },
    {
      label: 'Bestand',
      className: 'num',
      render: (item) => (
        <span style={{ fontWeight: 650, color: item.low_stock ? 'var(--danger)' : undefined }}>
          {formatNumber(item.stock_quantity, 2)} {item.unit}
        </span>
      ),
    },
    { label: 'Meldebestand', className: 'num', render: (item) => (Number(item.reorder_level) > 0 ? `${formatNumber(item.reorder_level, 2)} ${item.unit}` : '–') },
    {
      label: 'Status',
      render: (item) => (item.low_stock ? <Badge tone="red">nachbestellen</Badge> : <Badge tone="green">ok</Badge>),
    },
    {
      label: 'Aktionen',
      isActions: true,
      render: (item) => (
        <div className="table-actions">
          <Button size="sm" variant="primary" icon={<PackagePlus size={14} />} onClick={() => setPurchaseFor(item)}>
            Einkauf
          </Button>
          <Button size="sm" variant="secondary" onClick={() => setMovementFor({ item, kind: 'entnahme' })}>
            Entnahme
          </Button>
          <Button size="sm" variant="ghost" icon={<Pencil size={14} />} onClick={() => setItemForm(item)} aria-label={`${item.name} bearbeiten`} />
          <Button size="sm" variant="danger-ghost" icon={<Trash2 size={14} />} onClick={() => setDeleting(item)} aria-label={`${item.name} löschen`} />
        </div>
      ),
    },
  ]

  const movementColumns: TableColumn<StockMovement>[] = [
    { label: 'Datum', render: (movement) => formatDate(movement.moved_on) },
    { label: 'Rohstoff', render: (movement) => movement.item_name },
    { label: 'Art', render: (movement) => <Badge tone={movement.kind === 'zugang' ? 'green' : movement.kind === 'entnahme' ? 'amber' : 'gray'}>{movement.kind_display}</Badge> },
    {
      label: 'Menge',
      className: 'num',
      render: (movement) => {
        const sign = movement.kind === 'entnahme' ? '−' : movement.kind === 'zugang' ? '+' : Number(movement.quantity) < 0 ? '' : '+'
        return `${sign}${formatNumber(movement.quantity, 2)} ${movement.item_unit}`
      },
    },
    { label: 'Sud', render: (movement) => movement.brew_number ?? <span className="muted">–</span> },
    { label: 'Notiz', render: (movement) => movement.note || <span className="muted">–</span> },
  ]

  const confirmDelete = async () => {
    if (!deleting) return
    setDeleteBusy(true)
    try {
      await apiDelete(`/api/inventory-items/${deleting.id}/`)
      show(`Rohstoff „${deleting.name}“ gelöscht.`)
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
        title="Rohstoffe"
        subtitle="Malz, Hopfen, Hefe & Co.: Einkäufe erfassen, Bestand buchen, Meldebestände im Blick behalten."
        actions={
          <>
            <a className="btn btn-secondary" href="/api/inventory-items/?export=csv">
              <Download size={15} aria-hidden="true" /> CSV
            </a>
            <Button variant="primary" icon={<Plus size={16} />} onClick={() => setItemForm('new')}>
              Neuer Rohstoff
            </Button>
          </>
        }
      />

      {loading && !items ? (
        <LoadingState label="Lade Rohstoffe …" />
      ) : error && !items ? (
        <ErrorState message={error} onRetry={reload} />
      ) : (
        <div className="card">
          <div className="toolbar">
            <div className="search-box">
              <Search size={16} aria-hidden="true" />
              <input className="input" placeholder="Rohstoff oder Lieferant suchen …" value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Rohstoffe durchsuchen" />
            </div>
            <button
              type="button"
              className={`btn ${lowOnly ? 'btn-primary' : 'btn-secondary'} btn-sm`}
              onClick={() => setLowOnly((value) => !value)}
              aria-pressed={lowOnly}
            >
              Nur unter Meldebestand
            </button>
            <Button size="sm" variant="ghost" onClick={() => setMovementFor({ item: null, kind: 'zugang' })}>
              Bewegung buchen
            </Button>
            <span className="small muted">{filtered.length} Rohstoffe</span>
          </div>

          {filtered.length === 0 && (items?.length ?? 0) === 0 ? (
            <EmptyState
              icon={<Wheat size={24} aria-hidden="true" />}
              title="Noch keine Rohstoffe"
              description="Lege Malz, Hopfen und Hefe an. Einkäufe und Entnahmen buchst du anschließend direkt auf den Rohstoff."
              action={
                <Button variant="primary" icon={<Plus size={16} />} onClick={() => setItemForm('new')}>
                  Ersten Rohstoff anlegen
                </Button>
              }
            />
          ) : filtered.length === 0 ? (
            <EmptyState title="Keine Treffer" description="Kein Rohstoff passt zu Suche oder Filter." />
          ) : (
            <DataTable columns={columns} rows={filtered} rowKey={(item) => item.id} />
          )}
        </div>
      )}

      <section className="card" style={{ marginTop: 16 }}>
        <div className="card-title">
          <span>Bestandsbuch</span>
          <a className="small" href="/api/stock-movements/?export=csv">
            <Download size={13} style={{ verticalAlign: -2 }} aria-hidden="true" /> CSV
          </a>
        </div>
        <DataTable
          columns={movementColumns}
          rows={(movements ?? []).slice(0, 25)}
          rowKey={(movement) => movement.id}
          emptyText="Noch keine Bewegungen gebucht."
        />
      </section>

      {itemForm ? (
        <ItemFormModal item={itemForm === 'new' ? null : itemForm} onClose={() => setItemForm(null)} onSaved={reloadAll} />
      ) : null}
      {purchaseFor ? (
        <PurchaseModal
          item={purchaseFor === 'any' ? null : purchaseFor}
          onClose={() => setPurchaseFor(null)}
          onSaved={reloadAll}
        />
      ) : null}
      {movementFor ? (
        <MovementModal
          item={movementFor.item}
          kind={movementFor.kind}
          onClose={() => setMovementFor(null)}
          onSaved={reloadAll}
        />
      ) : null}
      {deleting ? (
        <ConfirmDialog
          title="Rohstoff löschen?"
          message={`„${deleting.name}“ wird dauerhaft gelöscht. Rohstoffe mit Einkäufen oder Bewegungen können nicht gelöscht werden – korrigiere dann den Bestand auf 0.`}
          busy={deleteBusy}
          onConfirm={() => void confirmDelete()}
          onCancel={() => setDeleting(null)}
        />
      ) : null}
    </>
  )
}
