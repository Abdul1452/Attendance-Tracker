import { forbidden, unauthorized } from '../lib/errors.js'

export const bearerToken = request => {
  const header = request.headers.authorization ?? ''
  const match = /^Bearer\s+(\S+)$/i.exec(header)
  return match ? match[1] : ''
}

/** Requires a valid bearer token and attaches the user to `request.user`. */
export function requireAuth(authService) {
  return (request, _response, next) => {
    const user = authService.authenticate(bearerToken(request))
    if (!user) throw unauthorized()
    request.user = user
    next()
  }
}

/** Requires the signed-in user to have the given role. Use after requireAuth. */
export function requireRole(role) {
  return (request, _response, next) => {
    if (request.user?.role !== role) throw forbidden(`${role} access is required.`)
    next()
  }
}
