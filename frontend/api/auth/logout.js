import { handleLogout } from '../_lib/handlers.js'

export default function handler(req, res) {
  return handleLogout(req, res)
}
