/**
 * Demo credentials. Prefer DEMO_PASSWORD from the environment.
 * When it is unset (secret not bound yet), sample-data mode accepts any
 * non-empty password for the demo username so the hosted app still works.
 */
export function getDemoUser() {
  const username = process.env.DEMO_USERNAME || 'demo@cursorhack.dev'
  const password = process.env.DEMO_PASSWORD
  if (password) {
    return { username, password, acceptAny: false }
  }
  return { username, password: '', acceptAny: true }
}
