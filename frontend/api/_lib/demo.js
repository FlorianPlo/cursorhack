/** Demo credentials — password comes from DEMO_PASSWORD (never hardcode it here). */
export function getDemoUser() {
  const username = process.env.DEMO_USERNAME || 'demo@cursorhack.dev'
  const password = process.env.DEMO_PASSWORD
  if (!password) {
    const err = new Error('DEMO_PASSWORD is not configured')
    err.code = 'DEMO_PASSWORD_MISSING'
    throw err
  }
  return { username, password }
}
