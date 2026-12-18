import { useState, type FormEvent } from 'react'

interface ConnectCardProps {
  onConnect: (apiKey: string) => void
  error: string | null
  initialKey?: string
}

export function ConnectCard({ onConnect, error, initialKey = '' }: ConnectCardProps) {
  const [apiKey, setApiKey] = useState(initialKey)

  function submit(e: FormEvent) {
    e.preventDefault()
    onConnect(apiKey)
  }

  return (
    <form className="connect" onSubmit={submit}>
      <p className="muted">
        Paste the API key from your Garmin account. We read your last week once, score it, and your pet wakes up.
      </p>
      <label className="field">
        <span className="field__label">
          Garmin API key
          <span className="tooltip" tabIndex={0} aria-label="Use the demo key: demo">
            <span className="tooltip__badge" aria-hidden="true">
              ?
            </span>
            <span className="tooltip__text" role="tooltip">
              Use the demo key: demo
            </span>
          </span>
        </span>
        <input
          className="input"
          type="text"
          autoComplete="off"
          spellCheck={false}
          placeholder="Paste your API key"
          value={apiKey}
          onChange={(e) => setApiKey(e.target.value)}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? 'connect-error' : undefined}
        />
      </label>
      {error && (
        <p className="form-error" id="connect-error" role="alert">
          {error}
        </p>
      )}
      <button className="btn btn--primary" type="submit">
        Connect
      </button>
    </form>
  )
}
