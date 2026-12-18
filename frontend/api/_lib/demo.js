/** Demo account identity — no password; the hosted app uses one-click demo login. */
export function getDemoUser() {
  return {
    username: process.env.DEMO_USERNAME || 'demo@cursorhack.dev',
  }
}
