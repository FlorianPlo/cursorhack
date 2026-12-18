import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { loginAsDemo, me } from '../api'
import { Pet } from '../components/Pet'

export default function Login() {
  const navigate = useNavigate()
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  useEffect(() => {
    let active = true
    me()
      .then(() => active && navigate('/', { replace: true }))
      .catch(() => {})
    return () => {
      active = false
    }
  }, [navigate])

  async function continueAsDemo() {
    setError(null)
    setSubmitting(true)
    try {
      await loginAsDemo()
      navigate('/', { replace: true })
    } catch (err) {
      setError((err as Error).message)
      setSubmitting(false)
    }
  }

  return (
    <main className="login">
      <div className="login__card">
        <div className="login__pet">
          <Pet state="happy" size={96} />
        </div>
        <h1>cursorhack</h1>
        <p className="muted">See what your watch data actually means.</p>

        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}

        <button className="btn btn--primary login__demo" type="button" onClick={continueAsDemo} disabled={submitting}>
          {submitting ? 'Opening demo…' : 'Continue as demo user'}
        </button>

        <p className="hint login__hint">Opens the pre-seeded demo account. No password needed.</p>
      </div>
    </main>
  )
}
