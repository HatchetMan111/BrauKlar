import { useMemo, useState, type FormEvent } from 'react'
import { Pencil, Plus, Search, Star, Trash2 } from 'lucide-react'
import { useApi } from '../lib/hooks'
import { apiDelete, apiPost, apiPut, errorMessage } from '../lib/api'
import type { Brew, TastingNote } from '../lib/types'
import { formatDate, todayIso } from '../lib/format'
import { useToast } from '../components/Toast'
import {
  Badge,
  Button,
  ConfirmDialog,
  EmptyState,
  ErrorState,
  Field,
  LoadingState,
  Modal,
  PageHeader,
} from '../components/ui'

function Stars({ score }: { score: number }) {
  return (
    <span style={{ color: '#d97706', letterSpacing: 1 }} aria-label={`Bewertung ${score} von 5`}>
      {'★'.repeat(score)}
      <span style={{ color: '#d6cec0' }}>{'★'.repeat(Math.max(0, 5 - score))}</span>
    </span>
  )
}

function TastingFormModal({
  tasting,
  brews,
  onClose,
  onSaved,
}: {
  tasting: TastingNote | null
  brews: Brew[]
  onClose: () => void
  onSaved: () => void
}) {
  const { show } = useToast()
  const [form, setForm] = useState({
    title: tasting?.title ?? '',
    brew: tasting?.brew ? String(tasting.brew) : '',
    tasted_on: tasting?.tasted_on ?? todayIso(),
    score: String(tasting?.score ?? 4),
    aroma: tasting?.aroma ?? '',
    appearance: tasting?.appearance ?? '',
    taste: tasting?.taste ?? '',
    finish: tasting?.finish ?? '',
    note: tasting?.note ?? '',
  })
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    setError(null)
    if (!form.title.trim()) {
      setError('Bitte eine Bezeichnung für die Verkostung eingeben.')
      return
    }
    setBusy(true)
    try {
      const payload = {
        title: form.title.trim(),
        brew: form.brew ? Number(form.brew) : null,
        tasted_on: form.tasted_on,
        score: Number(form.score),
        aroma: form.aroma,
        appearance: form.appearance,
        taste: form.taste,
        finish: form.finish,
        note: form.note,
      }
      if (tasting) await apiPut(`/api/tastings/${tasting.id}/`, payload)
      else await apiPost('/api/tastings/', payload)
      show(tasting ? 'Verkostungsnotiz gespeichert.' : 'Verkostungsnotiz angelegt.')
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
      title={tasting ? 'Verkostung bearbeiten' : 'Neue Verkostung'}
      onClose={onClose}
      size="lg"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            Abbrechen
          </Button>
          <Button variant="primary" type="submit" form="tasting-form" loading={busy}>
            Speichern
          </Button>
        </>
      }
    >
      <form id="tasting-form" onSubmit={submit} noValidate>
        {error ? (
          <div className="form-error-box" role="alert">
            {error}
          </div>
        ) : null}
        <div className="form-grid">
          <Field label="Bezeichnung" required className="span-2">
            <input className="input" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} autoFocus />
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
          <Field label="Verkostet am">
            <input className="input" type="date" value={form.tasted_on} onChange={(e) => setForm({ ...form, tasted_on: e.target.value })} />
          </Field>
          <Field label="Bewertung (1–5)">
            <select className="input" value={form.score} onChange={(e) => setForm({ ...form, score: e.target.value })}>
              {[5, 4, 3, 2, 1].map((value) => (
                <option key={value} value={value}>
                  {'★'.repeat(value)} ({value})
                </option>
              ))}
            </select>
          </Field>
          <Field label="Duft / Aroma">
            <input className="input" value={form.aroma} onChange={(e) => setForm({ ...form, aroma: e.target.value })} />
          </Field>
          <Field label="Aussehen">
            <input className="input" value={form.appearance} onChange={(e) => setForm({ ...form, appearance: e.target.value })} />
          </Field>
          <Field label="Geschmack" className="span-2">
            <textarea className="input" value={form.taste} onChange={(e) => setForm({ ...form, taste: e.target.value })} />
          </Field>
          <Field label="Abgang">
            <textarea className="input" value={form.finish} onChange={(e) => setForm({ ...form, finish: e.target.value })} />
          </Field>
          <Field label="Notiz">
            <textarea className="input" value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} />
          </Field>
        </div>
      </form>
    </Modal>
  )
}

export default function TastingsPage() {
  const { show } = useToast()
  const { data: tastings, loading, error, reload } = useApi<TastingNote[]>('/api/tastings/')
  const { data: brews } = useApi<Brew[]>('/api/brews/')
  const [search, setSearch] = useState('')
  const [editing, setEditing] = useState<TastingNote | null | 'new'>(null)
  const [deleting, setDeleting] = useState<TastingNote | null>(null)
  const [deleteBusy, setDeleteBusy] = useState(false)

  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase()
    return (tastings ?? []).filter((tasting) => {
      if (!query) return true
      return (
        tasting.title.toLowerCase().includes(query) ||
        (tasting.brew_number ?? '').toLowerCase().includes(query) ||
        tasting.note.toLowerCase().includes(query)
      )
    })
  }, [tastings, search])

  const confirmDelete = async () => {
    if (!deleting) return
    setDeleteBusy(true)
    try {
      await apiDelete(`/api/tastings/${deleting.id}/`)
      show('Verkostungsnotiz gelöscht.')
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
        title="Verkostung"
        subtitle="Sensorische Notizen zu deinen Bieren: Duft, Aussehen, Geschmack, Abgang und Bewertung – für gleichbleibende Qualität."
        actions={
          <Button variant="primary" icon={<Plus size={16} />} onClick={() => setEditing('new')}>
            Neue Verkostung
          </Button>
        }
      />

      {loading && !tastings ? (
        <LoadingState />
      ) : error && !tastings ? (
        <ErrorState message={error} onRetry={reload} />
      ) : (
        <>
          <div className="toolbar">
            <div className="search-box">
              <Search size={16} aria-hidden="true" />
              <input className="input" placeholder="Bezeichnung, Sud oder Notiz suchen …" value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Verkostungen durchsuchen" />
            </div>
            <span className="small muted">{filtered.length} Verkostungen</span>
          </div>

          {(tastings ?? []).length === 0 ? (
            <div className="card">
              <EmptyState
                icon={<Star size={24} aria-hidden="true" />}
                title="Noch keine Verkostungsnotizen"
                description="Halte fest, wie dein Bier riecht, aussieht und schmeckt. So erkennst du Veränderungen zwischen Suden und Rezeptversionen."
                action={
                  <Button variant="primary" icon={<Plus size={16} />} onClick={() => setEditing('new')}>
                    Erste Verkostung notieren
                  </Button>
                }
              />
            </div>
          ) : filtered.length === 0 ? (
            <div className="card">
              <EmptyState title="Keine Treffer" description="Keine Verkostung passt zur Suche." />
            </div>
          ) : (
            <div className="grid two-col">
              {filtered.map((tasting) => (
                <section className="card" key={tasting.id}>
                  <div className="card-title">
                    <span>
                      {tasting.title}{' '}
                      {tasting.brew_number ? <Badge tone="amber">{tasting.brew_number}</Badge> : null}
                    </span>
                    <Stars score={tasting.score} />
                  </div>
                  <div className="small muted" style={{ marginBottom: 10 }}>
                    Verkostet am {formatDate(tasting.tasted_on)}
                  </div>
                  <dl className="kv">
                    {tasting.aroma ? (
                      <>
                        <dt>Duft / Aroma</dt>
                        <dd>{tasting.aroma}</dd>
                      </>
                    ) : null}
                    {tasting.appearance ? (
                      <>
                        <dt>Aussehen</dt>
                        <dd>{tasting.appearance}</dd>
                      </>
                    ) : null}
                    {tasting.taste ? (
                      <>
                        <dt>Geschmack</dt>
                        <dd>{tasting.taste}</dd>
                      </>
                    ) : null}
                    {tasting.finish ? (
                      <>
                        <dt>Abgang</dt>
                        <dd>{tasting.finish}</dd>
                      </>
                    ) : null}
                    {tasting.note ? (
                      <>
                        <dt>Notiz</dt>
                        <dd>{tasting.note}</dd>
                      </>
                    ) : null}
                  </dl>
                  <div className="row" style={{ marginTop: 12 }}>
                    <Button size="sm" variant="secondary" icon={<Pencil size={14} />} onClick={() => setEditing(tasting)}>
                      Bearbeiten
                    </Button>
                    <Button size="sm" variant="danger-ghost" icon={<Trash2 size={14} />} onClick={() => setDeleting(tasting)}>
                      Löschen
                    </Button>
                  </div>
                </section>
              ))}
            </div>
          )}
        </>
      )}

      {editing ? (
        <TastingFormModal
          tasting={editing === 'new' ? null : editing}
          brews={brews ?? []}
          onClose={() => setEditing(null)}
          onSaved={reload}
        />
      ) : null}
      {deleting ? (
        <ConfirmDialog
          title="Verkostungsnotiz löschen?"
          message={`„${deleting.title}“ wird dauerhaft gelöscht.`}
          busy={deleteBusy}
          onConfirm={() => void confirmDelete()}
          onCancel={() => setDeleting(null)}
        />
      ) : null}
    </>
  )
}
