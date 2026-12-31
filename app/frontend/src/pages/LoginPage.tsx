import { useState, type FormEvent } from 'react'
import { Navigate, useLocation, useNavigate } from 'react-router-dom'
import { Beer, Loader2 } from 'lucide-react'
import { useAuth } from '../components/AuthContext'
import { errorMessage } from '../lib/api'
import { Button, Field } from '../components/ui'

export default function LoginPage() {
  const { user, loading, login } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  if (loading) {
    return (
      <div className="login-page">
        <Loader2 size={28} className="spin" aria-label="Lade …" />
      </div>
    )
  }
  if (user) {
    const from = (location.state as { from?: string } | null)?.from
    return <Navigate to={from && from !== '/login' ? from : '/'} replace />
  }

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    setError(null)
    if (!username.trim() || !password) {
      setError('Bitte Benutzername und Passwort eingeben.')
      return
    }
    setBusy(true)
    try {
      await login(username.trim(), password)
      navigate((location.state as { from?: string } | null)?.from ?? '/', { replace: true })
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="login-page">
      <form className="login-card" onSubmit={submit} noValidate>
        <div className="login-brand">
          <span className="brand-mark">
            <Beer size={27} aria-hidden="true" />
          </span>
          <h1>BrauKlar</h1>
          <p>Brauerei- und Biersteuerakte – lokal auf deinem Server.</p>
        </div>

        {error ? (
          <div className="form-error-box" role="alert">
            {error}
          </div>
        ) : null}

        <div className="stack" style={{ gap: 14 }}>
          <Field label="Benutzername" required>
            <input
              className="input"
              autoComplete="username"
              value={username}
              onChange={(event) => setUsername(event.target.value)}
              autoFocus
            />
          </Field>
          <Field label="Passwort" required>
            <input
              className="input"
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
            />
          </Field>
          <Button type="submit" variant="primary" className="btn-block" loading={busy}>
            Anmelden
          </Button>
        </div>
        <p className="login-footnote">
          Zugang vergessen? Im Container setzt <code>brauklar create-admin</code> ein neues Passwort.
        </p>
      </form>
    </div>
  )
}
