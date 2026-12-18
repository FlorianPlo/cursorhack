import { handleConnections } from '../_lib/handlers.js'

export default function handler(req, res) {
  return handleConnections(req, res)
}
