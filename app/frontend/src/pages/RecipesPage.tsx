import { useMemo, useState, type FormEvent } from 'react'
import { BookOpen, Pencil, Plus, Search, Trash2 } from 'lucide-react'
import { useApi } from '../lib/hooks'
import { apiDelete, apiPost, apiPut, errorMessage } from '../lib/api'
import type { Recipe, RecipeIngredient } from '../lib/types'
import { formatNumber } from '../lib/format'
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

interface IngredientDraft {
  kind: string
  name: string
  quantity: string
  unit: string
  note: string
}

const EMPTY_INGREDIENT: IngredientDraft = { kind: 'malz', name: '', quantity: '', unit: 'kg', note: '' }

const EMPTY_RECIPE = {
  name: '',
  style: '',
  description: '',
  batch_size_l: '20',
  target_og_plato: '',
  target_fg_plato: '',
  target_ibu: '',
  target_abv: '',
  boil_time_min: '60',
  notes: '',
}

function RecipeFormModal({
  recipe,
  onClose,
  onSaved,
}: {
  recipe: Recipe | null
  onClose: () => void
  onSaved: () => void
}) {
  const { show } = useToast()
  const [form, setForm] = useState(() => ({
    name: recipe?.name ?? EMPTY_RECIPE.name,
    style: recipe?.style ?? EMPTY_RECIPE.style,
    description: recipe?.description ?? EMPTY_RECIPE.description,
    batch_size_l: recipe?.batch_size_l ?? EMPTY_RECIPE.batch_size_l,
    target_og_plato: recipe?.target_og_plato ?? EMPTY_RECIPE.target_og_plato,
    target_fg_plato: recipe?.target_fg_plato ?? EMPTY_RECIPE.target_fg_plato,
    target_ibu: recipe?.target_ibu ?? EMPTY_RECIPE.target_ibu,
    target_abv: recipe?.target_abv ?? EMPTY_RECIPE.target_abv,
    boil_time_min: String(recipe?.boil_time_min ?? EMPTY_RECIPE.boil_time_min),
    notes: recipe?.notes ?? EMPTY_RECIPE.notes,
  }))
  const [ingredients, setIngredients] = useState<IngredientDraft[]>(
    recipe?.ingredients.map((ing) => ({
      kind: ing.kind,
      name: ing.name,
      quantity: ing.quantity,
      unit: ing.unit,
      note: ing.note,
    })) ?? [],
  )
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const set = (key: keyof typeof form, value: string) => setForm((current) => ({ ...current, [key]: value }))

  const updateIngredient = (index: number, key: keyof IngredientDraft, value: string) => {
    setIngredients((current) => current.map((ing, i) => (i === index ? { ...ing, [key]: value } : ing)))
  }

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    setError(null)
    if (!form.name.trim()) {
      setError('Bitte einen Namen für das Rezept eingeben.')
      return
    }
    const cleanIngredients: RecipeIngredient[] = []
    for (const ing of ingredients) {
      if (!ing.name.trim()) {
        setError('Bitte jede Zutat benennen oder die leere Zeile entfernen.')
        return
      }
      if (!ing.quantity || Number(ing.quantity) <= 0) {
        setError(`Bitte für „${ing.name}“ eine Menge größer als 0 eintragen.`)
        return
      }
      cleanIngredients.push({
        kind: ing.kind,
        name: ing.name.trim(),
        quantity: ing.quantity,
        unit: ing.unit,
        note: ing.note,
      })
    }
    const payload = {
      ...form,
      name: form.name.trim(),
      target_og_plato: form.target_og_plato || null,
      target_fg_plato: form.target_fg_plato || null,
      target_ibu: form.target_ibu || null,
      target_abv: form.target_abv || null,
      boil_time_min: Number(form.boil_time_min || 0),
      ingredients: cleanIngredients,
    }
    setBusy(true)
    try {
      if (recipe) await apiPut(`/api/recipes/${recipe.id}/`, payload)
      else await apiPost('/api/recipes/', payload)
      show(recipe ? 'Rezept gespeichert.' : 'Rezept angelegt.')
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
      title={recipe ? `Rezept bearbeiten: ${recipe.name}` : 'Neues Rezept'}
      onClose={onClose}
      size="lg"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            Abbrechen
          </Button>
          <Button variant="primary" type="submit" form="recipe-form" loading={busy}>
            Speichern
          </Button>
        </>
      }
    >
      <form id="recipe-form" onSubmit={submit} noValidate>
        {error ? (
          <div className="form-error-box" role="alert">
            {error}
          </div>
        ) : null}
        <div className="form-grid">
          <Field label="Name" required className="span-2">
            <input className="input" value={form.name} onChange={(e) => set('name', e.target.value)} autoFocus />
          </Field>
          <Field label="Biersorte">
            <input className="input" value={form.style} onChange={(e) => set('style', e.target.value)} placeholder="z. B. Helles" />
          </Field>
          <Field label="Sudmenge (l)">
            <input className="input" type="number" step="0.1" min="0" value={form.batch_size_l} onChange={(e) => set('batch_size_l', e.target.value)} />
          </Field>
          <Field label="Stammwürze (°P)">
            <input className="input" type="number" step="0.1" value={form.target_og_plato} onChange={(e) => set('target_og_plato', e.target.value)} />
          </Field>
          <Field label="Endvergärung (°P)">
            <input className="input" type="number" step="0.1" value={form.target_fg_plato} onChange={(e) => set('target_fg_plato', e.target.value)} />
          </Field>
          <Field label="Bittere (IBU)">
            <input className="input" type="number" step="0.1" value={form.target_ibu} onChange={(e) => set('target_ibu', e.target.value)} />
          </Field>
          <Field label="Alkohol (% vol)">
            <input className="input" type="number" step="0.1" value={form.target_abv} onChange={(e) => set('target_abv', e.target.value)} />
          </Field>
          <Field label="Kochzeit (min)">
            <input className="input" type="number" step="1" min="0" value={form.boil_time_min} onChange={(e) => set('boil_time_min', e.target.value)} />
          </Field>
          <Field label="Beschreibung" className="span-2">
            <textarea className="input" value={form.description} onChange={(e) => set('description', e.target.value)} />
          </Field>
          <Field label="Notizen" className="span-2">
            <textarea className="input" value={form.notes} onChange={(e) => set('notes', e.target.value)} />
          </Field>
        </div>

        <div className="row-between" style={{ marginTop: 18, marginBottom: 8 }}>
          <h3 style={{ fontSize: 15 }}>Zutaten</h3>
          <Button size="sm" icon={<Plus size={14} />} onClick={() => setIngredients((current) => [...current, { ...EMPTY_INGREDIENT }])}>
            Zutat hinzufügen
          </Button>
        </div>
        {ingredients.length === 0 ? (
          <p className="small muted">Noch keine Zutaten – füge Malz, Hopfen, Hefe oder Sonstiges hinzu.</p>
        ) : (
          <div className="stack" style={{ gap: 8 }}>
            {ingredients.map((ing, index) => (
              <div className="ingredient-row" key={index}>
                <Field label="Art">
                  <select className="input" value={ing.kind} onChange={(e) => updateIngredient(index, 'kind', e.target.value)}>
                    <option value="malz">Malz</option>
                    <option value="hopfen">Hopfen</option>
                    <option value="hefe">Hefe</option>
                    <option value="sonstiges">Sonstiges</option>
                  </select>
                </Field>
                <Field label="Zutat">
                  <input className="input" value={ing.name} onChange={(e) => updateIngredient(index, 'name', e.target.value)} />
                </Field>
                <Field label="Menge">
                  <input className="input" type="number" step="0.001" min="0" value={ing.quantity} onChange={(e) => updateIngredient(index, 'quantity', e.target.value)} />
                </Field>
                <Field label="Einheit">
                  <select className="input" value={ing.unit} onChange={(e) => updateIngredient(index, 'unit', e.target.value)}>
                    <option value="kg">kg</option>
                    <option value="g">g</option>
                    <option value="l">l</option>
                    <option value="Stk">Stk</option>
                  </select>
                </Field>
                <Field label="Hinweis">
                  <input className="input" value={ing.note} onChange={(e) => updateIngredient(index, 'note', e.target.value)} />
                </Field>
                <div className="item-row-actions">
                  <Button
                    variant="danger-ghost"
                    size="sm"
                    icon={<Trash2 size={15} />}
                    aria-label="Zutat entfernen"
                    onClick={() => setIngredients((current) => current.filter((_, i) => i !== index))}
                  />
                </div>
              </div>
            ))}
          </div>
        )}
      </form>
    </Modal>
  )
}

export default function RecipesPage() {
  const { data: recipes, loading, error, reload } = useApi<Recipe[]>('/api/recipes/')
  const { show } = useToast()
  const [search, setSearch] = useState('')
  const [editing, setEditing] = useState<Recipe | null | 'new'>(null)
  const [deleting, setDeleting] = useState<Recipe | null>(null)
  const [deleteBusy, setDeleteBusy] = useState(false)

  const filtered = useMemo(() => {
    const list = recipes ?? []
    const query = search.trim().toLowerCase()
    if (!query) return list
    return list.filter(
      (recipe) =>
        recipe.name.toLowerCase().includes(query) ||
        recipe.style.toLowerCase().includes(query) ||
        recipe.ingredients.some((ing) => ing.name.toLowerCase().includes(query)),
    )
  }, [recipes, search])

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
      label: 'Sudmenge',
      className: 'num',
      render: (recipe) => `${formatNumber(recipe.batch_size_l, 1)} l`,
    },
    {
      label: 'Zielwerte',
      render: (recipe) => (
        <span className="small muted">
          {recipe.target_og_plato ? `${formatNumber(recipe.target_og_plato, 1)} °P` : '–'}
          {recipe.target_ibu ? ` · ${formatNumber(recipe.target_ibu, 0)} IBU` : ''}
          {recipe.target_abv ? ` · ${formatNumber(recipe.target_abv, 1)} %` : ''}
        </span>
      ),
    },
    { label: 'Zutaten', className: 'num', render: (recipe) => recipe.ingredients.length },
    { label: 'Sude', className: 'num', render: (recipe) => recipe.brews_count },
    {
      label: 'Aktionen',
      isActions: true,
      render: (recipe) => (
        <div className="table-actions">
          <Button size="sm" variant="secondary" icon={<Pencil size={14} />} onClick={() => setEditing(recipe)}>
            Bearbeiten
          </Button>
          <Button size="sm" variant="danger-ghost" icon={<Trash2 size={14} />} onClick={() => setDeleting(recipe)}>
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
      await apiDelete(`/api/recipes/${deleting.id}/`)
      show(`Rezept „${deleting.name}“ gelöscht.`)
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
        title="Rezepte"
        subtitle="Bierrezepte mit Zielwerten und Zutaten – Grundlage für Sude, Etiketten und Rückverfolgbarkeit."
        actions={
          <Button variant="primary" icon={<Plus size={16} />} onClick={() => setEditing('new')}>
            Neues Rezept
          </Button>
        }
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
              <input
                className="input"
                placeholder="Rezept, Sorte oder Zutat suchen …"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                aria-label="Rezepte durchsuchen"
              />
            </div>
            <span className="small muted">
              {filtered.length} von {recipes?.length ?? 0} Rezepten
            </span>
          </div>
          {filtered.length === 0 && (recipes?.length ?? 0) === 0 ? (
            <EmptyState
              icon={<BookOpen size={24} aria-hidden="true" />}
              title="Noch keine Rezepte"
              description="Lege dein erstes Rezept an – mit Stammwürze, Bittere, Zutaten und Sudmenge. Daraus werden Sude und Etikettendaten übernommen."
              action={
                <Button variant="primary" icon={<Plus size={16} />} onClick={() => setEditing('new')}>
                  Erstes Rezept anlegen
                </Button>
              }
            />
          ) : filtered.length === 0 ? (
            <EmptyState title="Keine Treffer" description="Kein Rezept passt zur Suche – bitte Suchbegriff ändern." />
          ) : (
            <DataTable columns={columns} rows={filtered} rowKey={(recipe) => recipe.id} />
          )}
        </div>
      )}

      {editing ? (
        <RecipeFormModal
          recipe={editing === 'new' ? null : editing}
          onClose={() => setEditing(null)}
          onSaved={reload}
        />
      ) : null}

      {deleting ? (
        <ConfirmDialog
          title="Rezept löschen?"
          message={`„${deleting.name}“ wird dauerhaft gelöscht. Rezepte mit vorhandenen Suden können nicht gelöscht werden.`}
          busy={deleteBusy}
          onConfirm={confirmDelete}
          onCancel={() => setDeleting(null)}
        />
      ) : null}
    </>
  )
}
