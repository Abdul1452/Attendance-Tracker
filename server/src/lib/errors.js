/** An error that is safe to show to API clients. */
export class HttpError extends Error {
  /**
   * @param {number} status HTTP status code
   * @param {string} message Human readable, client-safe message
   * @param {object} [details] Optional structured details (for example validation issues)
   */
  constructor(status, message, details) {
    super(message)
    this.name = 'HttpError'
    this.status = status
    this.details = details
  }
}

export const badRequest = (message, details) => new HttpError(400, message, details)
export const unauthorized = (message = 'Sign in to continue.') => new HttpError(401, message)
export const forbidden = (message = 'You do not have access to this resource.') => new HttpError(403, message)
export const notFound = (message = 'The requested resource was not found.') => new HttpError(404, message)
export const conflict = (message, details) => new HttpError(409, message, details)
