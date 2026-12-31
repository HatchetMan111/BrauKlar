import { useEffect, useState, type FormEvent } from 'react'
import { KeyRound, Save, Building2 } from 'lucide-react'
import { useApi } from '../lib/hooks'
import { apiPost, apiPut, errorMessage } from '../lib/api'
import type { AppSettings } from '../lib/types'
import { useToast } from '../components/Toast'
import { Button, ErrorState, Field, LoadingState, PageHeader } from '../components/ui'

export default function SettingsPage() {
  const { show } = useToast()
  const { data: settings, loading, error, reload } = useApi<AppSettings>('/api/settings/')
  const [form, setForm] = useState<AppSettings | null>(null)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const [pw, setPw] = useState({ current: '', next: '', repeat: '' })
  const [pwError, setPwError] = useState<string | null>(null)
  const [pwBusy, setPwBusy] = useState(false)

  useEffect(() => {
    if (settings) setForm(settings)
  }, [settings])

  const save = async (event: FormEvent) => {
    event.preventDefault()
    if (!form) return
    setSaveError(null)
    if (!form.brewery_name.trim()) {
      setSaveError('Bitte einen Brauerei-Namen eingeben.')
      return
    }
    setBusy(true)
    try {
      const saved = await apiPut<AppSettings>('/api/settings/', {
        brewery_name: form.brewery_name.trim(),
        street: form.street,
        zip_code: form.zip_code,
        city: form.city,
        phone: form.phone,
        email: form.email,
        website: form.website,
        tax_number: form.tax_number,
        tax_rate_per_hl: form.tax_rate_per_hl || '14.53',
        default_tax_percent: form.default_tax_percent || '19.00',
        invoice_prefix: form.invoice_prefix || 'RE',
        notes: form.notes,
      })
      setForm(saved)
      show('Einstellungen gespeichert.')
      reload()
    } catch (err) {
      setSaveError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  const changePassword = async (event: FormEvent) => {
    event.preventDefault()
    setPwError(null)
    if (!pw.current || !pw.next) {
      setPwError('Bitte aktuelles und neues Passwort eingeben.')
      return
    }
    if (pw.next !== pw.repeat) {
      setPwError('Die neuen Passwörter stimmen nicht überein.')
      return
    }
    if (pw.next.length < 10) {
      setPwError('Das neue Passwort muss mindestens 10 Zeichen lang sein.')
      return
    }
    setPwBusy(true)
    try {
      await apiPost('/api/auth/change-password/', { current_password: pw.current, new_password: pw.next })
      show('Passwort wurde geändert.')
      setPw({ current: '', next: '', repeat: '' })
    } catch (err) {
      setPwError(errorMessage(err))
    } finally {
      setPwBusy(false)
    }
  }

  const update = <K extends keyof AppSettings>(key: K, value: AppSettings[K]) => {
    if (form) setForm({ ...form, [key]: value })
  }

  return (
    <>
      <PageHeader
        title="Einstellungen"
        subtitle="Betriebsdaten, Biersteuersatz, Rechnungsvorgaben und dein Passwort."
      />

      {loading && !form ? (
        <LoadingState />
      ) : error && !form ? (
        <ErrorState message={error} onRetry={reload} />
      ) : form ? (
        <div className="grid two-col" style={{ alignItems: 'start' }}>
          <section className="card">
            <div className="card-title">
              <span>
                <Building2 size={17} aria-hidden="true" style={{ verticalAlign: -3, marginRight: 6 }} />
                Brauerei &amp; Steuer
              </span>
            </div>
            <form onSubmit={save} noValidate>
              {saveError ? (
                <div className="form-error-box" role="alert">
                  {saveError}
                </div>
              ) : null}
              <div className="form-grid">
                <Field label="Brauerei-Name" required className="span-2">
                  <input className="input" value={form.brewery_name} onChange={(e) => update('brewery_name', e.target.value)} />
                </Field>
                <Field label="Straße" className="span-2">
                  <input className="input" value={form.street} onChange={(e) => update('street', e.target.value)} />
                </Field>
                <Field label="PLZ">
                  <input className="input" value={form.zip_code} onChange={(e) => update('zip_code', e.target.value)} />
                </Field>
                <Field label="Ort">
                  <input className="input" value={form.city} onChange={(e) => update('city', e.target.value)} />
                </Field>
                <Field label="Telefon">
                  <input className="input" value={form.phone} onChange={(e) => update('phone', e.target.value)} />
                </Field>
                <Field label="E-Mail">
                  <input className="input" type="email" value={form.email} onChange={(e) => update('email', e.target.value)} />
                </Field>
                <Field label="Website">
                  <input className="input" value={form.website} onChange={(e) => update('website', e.target.value)} />
                </Field>
                <Field label="Steuernummer">
                  <input className="input" value={form.tax_number} onChange={(e) => update('tax_number', e.target.value)} />
                </Field>
                <Field label="Biersteuersatz (€/hl)" hint="Regelsteuersatz 14,53 €/hl; ggf. Kleinbrauerei-Staffel eintragen">
                  <input className="input" type="number" step="0.01" min="0" value={form.tax_rate_per_hl} onChange={(e) => update('tax_rate_per_hl', e.target.value)} />
                </Field>
                <Field label="Umsatzsteuer Standard (%)" hint="Vorgabe für neue Positionen">
                  <input className="input" type="number" step="0.01" min="0" value={form.default_tax_percent} onChange={(e) => update('default_tax_percent', e.target.value)} />
                </Field>
                <Field label="Rechnungspräfix" hint="z. B. RE → RE-2026-0001">
                  <input className="input" value={form.invoice_prefix} onChange={(e) => update('invoice_prefix', e.target.value)} />
                </Field>
                <Field label="Notizen" className="span-2">
                  <textarea className="input" value={form.notes} onChange={(e) => update('notes', e.target.value)} />
                </Field>
              </div>
              <div className="form-actions">
                <Button type="submit" variant="primary" icon={<Save size={15} />} loading={busy}>
                  Einstellungen speichern
                </Button>
              </div>
            </form>
          </section>

          <div className="stack">
            <section className="card">
              <div className="card-title">
                <span>
                  <KeyRound size={17} aria-hidden="true" style={{ verticalAlign: -3, marginRight: 6 }} />
                  Passwort ändern
                </span>
              </div>
              <form onSubmit={changePassword} noValidate>
                {pwError ? (
                  <div className="form-error-box" role="alert">
                    {pwError}
                  </div>
                ) : null}
                <div className="stack" style={{ gap: 12 }}>
                  <Field label="Aktuelles Passwort" required>
                    <input className="input" type="password" autoComplete="current-password" value={pw.current} onChange={(e) => setPw({ ...pw, current: e.target.value })} />
                  </Field>
                  <Field label="Neues Passwort" required hint="Mindestens 10 Zeichen, nicht zu einfach">
                    <input className="input" type="password" autoComplete="new-password" value={pw.next} onChange={(e) => setPw({ ...pw, next: e.target.value })} />
                  </Field>
                  <Field label="Neues Passwort wiederholen" required>
                    <input className="input" type="password" autoComplete="new-password" value={pw.repeat} onChange={(e) => setPw({ ...pw, repeat: e.target.value })} />
                  </Field>
                </div>
                <div className="form-actions">
                  <Button type="submit" variant="secondary" loading={pwBusy}>
                    Passwort ändern
                  </Button>
                </div>
              </form>
            </section>

            <section className="card">
              <div className="card-title">
                <span>Über BrauKlar</span>
              </div>
              <p className="small muted">
                BrauKlar 1.0.0 – lokale Brauerei- und Biersteuerakte. Alle Daten liegen auf deinem eigenen Server
                (PostgreSQL im Container); es gibt keine Telemetrie, keine Tracker und keine externen Dienste.
              </p>
            </section>
          </div>
        </div>
      ) : null}
    </>
  )
}
