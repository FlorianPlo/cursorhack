import { useEffect, useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { getDemoLogin, isUnauthorized, login, me } from '../api'
import { Pet } from '../components/Pet'

export default function Login() {
  const navigate = useNavigate()
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [demo, setDemo] = useState<{ username: string; password: string; acceptAny?: boolean } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  useEffect(() => {
    let active = true
    me()
      .then(() => active && navigate('/', { replace: true }))
      .catch(() => {})
    getDemoLogin()
      .then((creds) => {
        if (active) setDemo(creds)
      })
      .catch(() => {})
    return () => {
      active = false
    }
  }, [navigate])

  async function submit(e: FormEvent) {
    e.preventDefault()
    setError(null)
    setSubmitting(true)
    try {
      await login(username.trim(), password)
      navigate('/', { replace: true })
    } catch (err) {
      setError(isUnauthorized(err) ? 'Wrong username or password.' : (err as Error).message)
      setSubmitting(false)
    }
  }

  function useDemo() {
    if (!demo) return
    setUsername(demo.username)
    setPassword(demo.password)
    setError(null)
  }

  return (
    <main className="login">
      <div className="login__card">
        <div className="login__pet">
          <Pet state="happy" size={96} />
        </div>
        <h1>Log in</h1>
        <p className="muted">See what your watch data actually means.</p>

        <form className="login__form" onSubmit={submit} noValidate>
          <label className="field">
            <span className="field__label">Username</span>
            <input
              className="input"
              type="text"
              name="username"
              autoComplete="username"
              autoCapitalize="none"
              spellCheck={false}
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              aria-invalid={error ? true : undefined}
              required
            />
          </label>
          <label className="field">
            <span className="field__label">Password</span>
            <input
              className="input"
              type="password"
              name="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              aria-invalid={error ? true : undefined}
              required
            />
          </label>

          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}

          <button className="btn btn--primary" type="submit" disabled={submitting || !username || !password}>
            {submitting ? 'Logging in…' : 'Log in'}
          </button>
        </form>

        <div className="demo-hint">
          <div>
            <div className="demo-hint__title">Demo login</div>
            <div className="demo-hint__creds">
              {demo ? (
                demo.acceptAny ? (
                  <>
                    <code>{demo.username}</code> / any password
                  </>
                ) : (
                  <>
                    <code>{demo.username}</code> / <code>{demo.password}</code>
                  </>
                )
              ) : (
                <span className="muted">Loading demo credentials…</span>
              )}
            </div>
          </div>
          <button className="btn btn--ghost btn--small" type="button" onClick={useDemo} disabled={!demo}>
            Fill in
          </button>
        </div>
      </div>
    </main>
  )
}
