import { useEffect, useState, type FormEvent } from 'react'
import { FileText, Pencil, Search, Tags } from 'lucide-react'
import { useApi } from '../lib/hooks'
import { apiPut, errorMessage } from '../lib/api'
import type { LabelData, Recipe } from '../lib/types'
import { formatNumber } from '../lib/format'
import { useToast } from '../components/Toast'
import {
  Badge,
  Button,
  DataTable,
  EmptyState,
  ErrorState,
  Field,
  LoadingState,
  Modal,
  PageHeader,
  type TableColumn,
} from '../components/ui'

const EMPTY_LABEL: LabelData = {
  product_name: '',
  beer_style: '',
  ingredients_text: 'Wasser, Gerstenmalz, Hopfen, Hefe',
  allergens: 'Glutenhaltiges Getreide (Gerste)',
  alcohol_percent: null,
  original_gravity: null,
  net_volume_ml: 500,
  best_before_months: 6,
  lot_number: '',
  manufacturer_name: '',
  manufacturer_address: '',
  additional_info: '',
}

function LabelEditModal({ recipe, onClose, onSaved }: { recipe: Recipe; onClose: () => void; onSaved: () => void }) {
  const { show } = useToast()
  const { data, loading, error, reload } = useApi<LabelData>(`/api/recipes/${recipe.id}/label/`)
  const [form, setForm] = useState<LabelData>(EMPTY_LABEL)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (data) setForm(data)
  }, [data])

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    setSaveError(null)
    if (!form.product_name.trim()) {
      setSaveError('Bitte einen Produktnamen für das Etikett eintragen.')
      return
    }
    setBusy(true)
    try {
      await apiPut(`/api/recipes/${recipe.id}/label/`, {
        ...form,
        product_name: form.product_name.trim(),
        alcohol_percent: form.alcohol_percent || null,
        original_gravity: form.original_gravity || null,
        net_volume_ml: Number(form.net_volume_ml || 0),
        best_before_months: Number(form.best_before_months || 0),
      })
      show('Etikettendaten gespeichert.')
      onSaved()
      onClose()
    } catch (err) {
      setSaveError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  const manufacturer = [form.manufacturer_name, form.manufacturer_address].filter(Boolean).join('\n')

  return (
    <Modal
      title={`Etikett: ${recipe.name}`}
      onClose={onClose}
      size="lg"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            Abbrechen
          </Button>
          <Button variant="primary" type="submit" form="label-form" loading={busy}>
            Speichern
          </Button>
        </>
      }
    >
      {loading && !data ? (
        <LoadingState label="Lade Etikettendaten …" />
      ) : error && !data ? (
        <ErrorState message={error} onRetry={reload} />
      ) : (
        <form id="label-form" onSubmit={submit} noValidate>
          {saveError ? (
            <div className="form-error-box" role="alert">
              {saveError}
            </div>
          ) : null}
          <div className="grid two-col" style={{ gap: 18 }}>
            <div className="form-grid" style={{ gridTemplateColumns: '1fr 1fr' }}>
              <Field label="Produktname" required className="span-2">
                <input className="input" value={form.product_name} onChange={(e) => setForm({ ...form, product_name: e.target.value })} />
              </Field>
              <Field label="Biersorte" className="span-2">
                <input className="input" value={form.beer_style} onChange={(e) => setForm({ ...form, beer_style: e.target.value })} />
              </Field>
              <Field label="Alkohol (% vol)">
                <input className="input" type="number" step="0.1" value={form.alcohol_percent ?? ''} onChange={(e) => setForm({ ...form, alcohol_percent: e.target.value || null })} />
              </Field>
              <Field label="Stammwürze (°P)">
                <input className="input" type="number" step="0.1" value={form.original_gravity ?? ''} onChange={(e) => setForm({ ...form, original_gravity: e.target.value || null })} />
              </Field>
              <Field label="Nennfüllmenge (ml)">
                <input className="input" type="number" step="1" min="1" value={form.net_volume_ml} onChange={(e) => setForm({ ...form, net_volume_ml: Number(e.target.value) })} />
              </Field>
              <Field label="Mindesthaltbarkeit (Monate)">
                <input className="input" type="number" step="1" min="0" value={form.best_before_months} onChange={(e) => setForm({ ...form, best_before_months: Number(e.target.value) })} />
              </Field>
              <Field label="Los-Kennzeichnung">
                <input className="input" value={form.lot_number} onChange={(e) => setForm({ ...form, lot_number: e.target.value })} placeholder="z. B. L-2026-01" />
              </Field>
              <Field label="Zutaten" className="span-2">
                <textarea className="input" value={form.ingredients_text} onChange={(e) => setForm({ ...form, ingredients_text: e.target.value })} />
              </Field>
              <Field label="Allergene" className="span-2">
                <input className="input" value={form.allergens} onChange={(e) => setForm({ ...form, allergens: e.target.value })} />
              </Field>
              <Field label="Hersteller" className="span-2">
                <input className="input" value={form.manufacturer_name} onChange={(e) => setForm({ ...form, manufacturer_name: e.target.value })} />
              </Field>
              <Field label="Anschrift" className="span-2">
                <textarea className="input" value={form.manufacturer_address} onChange={(e) => setForm({ ...form, manufacturer_address: e.target.value })} />
              </Field>
              <Field label="Zusatzangaben" className="span-2">
                <textarea className="input" value={form.additional_info} onChange={(e) => setForm({ ...form, additional_info: e.target.value })} placeholder="z. B. Trinktemperatur, Zutatenhinweis" />
              </Field>
            </div>

            <div>
              <div className="small muted" style={{ marginBottom: 8, textAlign: 'center' }}>
                Vorschau
              </div>
              <div className="label-preview" aria-label="Etikettenvorschau">
                <div className="lp-band" />
                <h3>{form.product_name || recipe.name}</h3>
                <div className="lp-style">{form.beer_style || recipe.style || 'Biersorte'}</div>
                <div className="lp-meta">
                  {form.alcohol_percent ? <span>Alkohol: {formatNumber(form.alcohol_percent, 1)} % vol</span> : null}
                  {form.original_gravity ? <span>Stammwürze: {formatNumber(form.original_gravity, 1)} °P</span> : null}
                  <span>Nennfüllmenge: {form.net_volume_ml} ml</span>
                  {form.lot_number ? <span>Los: {form.lot_number}</span> : null}
                  <span>MHD: {form.best_before_months} Monate ab Abfüllung</span>
                </div>
                <div className="lp-ingredients">
                  <div>
                    <strong>Zutaten:</strong> {form.ingredients_text}
                  </div>
                  {form.allergens ? (
                    <div>
                      <strong>Allergene:</strong> {form.allergens}
                    </div>
                  ) : null}
                  {manufacturer ? (
                    <div style={{ whiteSpace: 'pre-wrap', color: 'var(--muted)' }}>{manufacturer}</div>
                  ) : null}
                  {form.additional_info ? <div className="muted">{form.additional_info}</div> : null}
                </div>
              </div>
              <p className="small muted" style={{ marginTop: 10 }}>
                Pflichtangaben nach LMIV als Hilfe – bitte vor dem Druck mit den eigenen Produktdaten abgleichen.
              </p>
            </div>
          </div>
        </form>
      )}
    </Modal>
  )
}

export default function LabelsPage() {
  const { data: recipes, loading, error, reload } = useApi<Recipe[]>('/api/recipes/')
  const [search, setSearch] = useState('')
  const [editing, setEditing] = useState<Recipe | null>(null)

  const filtered = (recipes ?? []).filter((recipe) => {
    const query = search.trim().toLowerCase()
    if (!query) return true
    return recipe.name.toLowerCase().includes(query) || recipe.style.toLowerCase().includes(query)
  })

  const columns: TableColumn<Recipe>[] = [
    {
      label: 'Rezept',
      render: (recipe) => (
        <div>
          <div className="list-title">{recipe.name}</div>
          <div className="list-sub">{recipe.style || 'ohne Sortenangabe'}</div>
        </div>
      ),
    },
    {
      label: 'Etikett',
      render: (recipe) => (recipe.has_label ? <Badge tone="green">Daten hinterlegt</Badge> : <Badge tone="gray">Standardwerte</Badge>),
    },
    {
      label: 'Aktionen',
      isActions: true,
      render: (recipe) => (
        <div className="table-actions">
          <Button size="sm" variant="secondary" icon={<Pencil size={14} />} onClick={() => setEditing(recipe)}>
            Bearbeiten
          </Button>
          <a className="btn btn-ghost btn-sm" href={`/api/recipes/${recipe.id}/label.pdf`} target="_blank" rel="noreferrer">
            <FileText size={14} aria-hidden="true" /> PDF
          </a>
        </div>
      ),
    },
  ]

  return (
    <>
      <PageHeader
        title="Etiketten & Kennzeichnung"
        subtitle="Pflichtangaben für dein Bieretikett: Zutaten, Allergene, Alkohol, Stammwürze, Füllmenge, MHD, Los und Hersteller – mit Vorschau und PDF."
      />

      {loading && !recipes ? (
        <LoadingState />
      ) : error && !recipes ? (
        <ErrorState message={error} onRetry={reload} />
      ) : (
        <div className="card">
          <div className="toolbar">
            <div className="search-box">
              <Search size={16} aria-hidden="true" />
              <input className="input" placeholder="Rezept oder Sorte suchen …" value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Rezepte durchsuchen" />
            </div>
            <span className="small muted">{filtered.length} Rezepte</span>
          </div>
          {(recipes ?? []).length === 0 ? (
            <EmptyState
              icon={<Tags size={24} aria-hidden="true" />}
              title="Noch keine Rezepte für Etiketten"
              description="Lege zuerst ein Rezept an – danach kannst du hier die Kennzeichnungsdaten pflegen und das Etikett als PDF drucken."
            />
          ) : (
            <DataTable columns={columns} rows={filtered} rowKey={(recipe) => recipe.id} emptyText="Kein Rezept passt zur Suche." />
          )}
        </div>
      )}

      {editing ? (
        <LabelEditModal recipe={editing} onClose={() => setEditing(null)} onSaved={reload} />
      ) : null}
    </>
  )
}
