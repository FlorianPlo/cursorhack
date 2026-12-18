import { handleLogin } from '../_lib/handlers.js'

export default function handler(req, res) {
  return handleLogin(req, res)
}
