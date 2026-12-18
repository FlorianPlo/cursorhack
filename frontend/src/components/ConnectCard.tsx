interface ConnectCardProps {
  onStartDemo: () => void
  onConnect: (providerId: string) => void
  error: string | null
}

const PROVIDERS = [
  { id: 'garmin', name: 'Garmin', mark: GarminMark },
  { id: 'apple-health', name: 'Apple Health', mark: AppleHealthMark },
  { id: 'coros', name: 'COROS', mark: CorosMark },
] as const

export function ConnectCard({ onStartDemo, onConnect, error }: ConnectCardProps) {
  return (
    <div className="connect">
      <p className="muted">
        Link a watch or health app. We read your last week once, score it, and your pet wakes up.
      </p>
      <ul className="providers">
        {PROVIDERS.map(({ id, name, mark: Mark }) => (
          <li key={id} className="provider">
            <span className="provider__mark" aria-hidden="true">
              <Mark />
            </span>
            <span className="provider__name">{name}</span>
            <button
              className="btn btn--ghost btn--small"
              type="button"
              aria-label={`Connect ${name}`}
              onClick={() => onConnect(id)}
            >
              Connect
            </button>
          </li>
        ))}
      </ul>
      {error && (
        <p className="form-error" id="connect-error" role="alert">
          {error}
        </p>
      )}
      <div className="connect__demo">
        <p className="muted">No watch handy? Start the sample week instead.</p>
        <button className="btn btn--primary" type="button" onClick={onStartDemo}>
          Start demo
        </button>
      </div>
    </div>
  )
}

function GarminMark() {
  return (
    <svg viewBox="0 0 32 32" width="22" height="22">
      <path d="M16 6.5 26 25.5H6Z" fill="#5BA4D6" />
      <path d="M16 13.2 20.8 22.2H11.2Z" fill="#0E1116" />
    </svg>
  )
}

function AppleHealthMark() {
  return (
    <svg viewBox="0 0 32 32" width="22" height="22">
      <path
        d="M16 26s-8.4-5.1-8.4-10.4A4.7 4.7 0 0 1 16 12.4a4.7 4.7 0 0 1 8.4 3.2C24.4 20.9 16 26 16 26Z"
        fill="#FF5A7A"
      />
    </svg>
  )
}

function CorosMark() {
  return (
    <svg viewBox="0 0 32 32" width="22" height="22">
      <path d="M8 22.5 16 8l8 14.5" fill="none" stroke="#7DDA58" strokeWidth="2.6" strokeLinejoin="round" />
      <path d="M11.4 18.4h9.2" stroke="#7DDA58" strokeWidth="2.6" strokeLinecap="round" />
    </svg>
  )
}
