import { useState, type FormEvent } from 'react'
import { apiPost, apiPut, errorMessage } from '../lib/api'
import type { Brew, Recipe } from '../lib/types'
import { useToast } from './Toast'
import { Button, Field, Modal } from './ui'

export const BREW_STATUSES = [
  { value: 'geplant', label: 'Geplant' },
  { value: 'gebraut', label: 'Gebraut' },
  { value: 'gaert', label: 'Gärung' },
  { value: 'reift', label: 'Reifung' },
  { value: 'abgefuellt', label: 'Abgefüllt' },
  { value: 'archiviert', label: 'Archiviert' },
]

export function BrewFormModal({
  brew,
  recipes,
  suggestedNumber,
  onClose,
  onSaved,
}: {
  brew: Brew | null
  recipes: Recipe[]
  suggestedNumber?: string
  onClose: () => void
  onSaved: (saved: Brew) => void
}) {
  const { show } = useToast()
  const [form, setForm] = useState(() => ({
    brew_number: brew?.brew_number ?? suggestedNumber ?? '',
    recipe: brew?.recipe ? String(brew.recipe) : recipes[0] ? String(recipes[0].id) : '',
    brewed_on: brew?.brewed_on ?? '',
    status: brew?.status ?? 'geplant',
    volume_l: brew?.volume_l ?? '',
    og_plato: brew?.og_plato ?? '',
    fg_plato: brew?.fg_plato ?? '',
    notes: brew?.notes ?? '',
  }))
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const set = (key: keyof typeof form, value: string) => setForm((current) => ({ ...current, [key]: value }))

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    setError(null)
    if (!form.brew_number.trim()) {
      setError('Bitte eine Sudnummer eingeben (z. B. S-2026-001).')
      return
    }
    if (!form.recipe) {
      setError('Bitte ein Rezept auswählen. Lege bei Bedarf zuerst ein Rezept an.')
      return
    }
    const payload = {
      brew_number: form.brew_number.trim(),
      recipe: Number(form.recipe),
      brewed_on: form.brewed_on || null,
      status: form.status,
      volume_l: form.volume_l || null,
      og_plato: form.og_plato || null,
      fg_plato: form.fg_plato || null,
      notes: form.notes,
    }
    setBusy(true)
    try {
      const saved = brew
        ? await apiPut<Brew>(`/api/brews/${brew.id}/`, payload)
        : await apiPost<Brew>('/api/brews/', payload)
      show(brew ? 'Sud gespeichert.' : 'Sud angelegt.')
      onSaved(saved)
      onClose()
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal
      title={brew ? `Sud bearbeiten: ${brew.brew_number}` : 'Neuer Sud'}
      onClose={onClose}
      size="lg"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            Abbrechen
          </Button>
          <Button variant="primary" type="submit" form="brew-form" loading={busy}>
            Speichern
          </Button>
        </>
      }
    >
      <form id="brew-form" onSubmit={submit} noValidate>
        {error ? (
          <div className="form-error-box" role="alert">
            {error}
          </div>
        ) : null}
        <div className="form-grid">
          <Field label="Sudnummer" required hint="Eindeutig, z. B. S-2026-001">
            <input className="input" value={form.brew_number} onChange={(e) => set('brew_number', e.target.value)} autoFocus />
          </Field>
          <Field label="Rezept" required>
            <select className="input" value={form.recipe} onChange={(e) => set('recipe', e.target.value)}>
              {recipes.length === 0 ? <option value="">– kein Rezept vorhanden –</option> : null}
              {recipes.map((recipe) => (
                <option key={recipe.id} value={recipe.id}>
                  {recipe.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Braudatum">
            <input className="input" type="date" value={form.brewed_on} onChange={(e) => set('brewed_on', e.target.value)} />
          </Field>
          <Field label="Status">
            <select className="input" value={form.status} onChange={(e) => set('status', e.target.value)}>
              {BREW_STATUSES.map((status) => (
                <option key={status.value} value={status.value}>
                  {status.label}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Ausbeute (l)">
            <input className="input" type="number" step="0.1" min="0" value={form.volume_l} onChange={(e) => set('volume_l', e.target.value)} />
          </Field>
          <Field label="Stammwürze (°P)">
            <input className="input" type="number" step="0.01" value={form.og_plato} onChange={(e) => set('og_plato', e.target.value)} />
          </Field>
          <Field label="Endvergärung (°P)">
            <input className="input" type="number" step="0.01" value={form.fg_plato} onChange={(e) => set('fg_plato', e.target.value)} />
          </Field>
          <Field label="Notizen" className="span-2">
            <textarea className="input" value={form.notes} onChange={(e) => set('notes', e.target.value)} />
          </Field>
        </div>
      </form>
    </Modal>
  )
}
