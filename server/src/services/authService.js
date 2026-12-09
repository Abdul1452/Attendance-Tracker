import { createHash, randomBytes } from 'node:crypto'
import { notFound, unauthorized } from '../lib/errors.js'
import { hashPassword, verifyPassword } from '../lib/passwords.js'
import { toPublicUser } from '../lib/format.js'

/*
 * Interim authentication: email + password sign-in that issues an opaque
 * bearer token. Only the SHA-256 hash of the token is stored, so a database
 * leak does not expose usable tokens. The accounts and access workstream can
 * replace this module without touching the attendance services.
 */

const hashToken = token => createHash('sha256').update(token).digest('hex')
// Used when the email is unknown so the response time does not reveal whether an account exists.
const dummyHashPromise = hashPassword(randomBytes(16).toString('hex'))

/** Accounts used by the one-click demo sign-in. */
export const DEMO_ACCOUNTS = Object.freeze({ Teacher: 'teacher-001', Student: 's-001' })

export function createAuthService({ repos, config, clock }) {
  const issueToken = account => {
    const now = clock()
    const accessToken = randomBytes(32).toString('base64url')
    const expiresAt = new Date(now.getTime() + config.tokenTtlMinutes * 60000).toISOString()
    repos.tokens.removeExpired(now.toISOString())
    repos.tokens.insert({ tokenHash: hashToken(accessToken), userId: account.id, createdAt: now.toISOString(), expiresAt })
    return { accessToken, expiresAt, user: toPublicUser(account) }
  }

  return {
    async login(email, password) {
      const account = repos.users.findByEmailWithPassword(email)
      const valid = await verifyPassword(password, account?.passwordHash ?? await dummyHashPromise)
      if (!account || !valid) throw unauthorized('Email or password is incorrect.')
      return issueToken(account)
    },

    /**
     * Passwordless demo sign-in: "Continue as a teacher/student" goes straight
     * in as the seeded demo account. A token is still issued so the API knows
     * who made each change (needed for course access and the audit trail).
     * Disabled when config.demoLogin is false (the default in production).
     */
    demoLogin(role) {
      if (!config.demoLogin) throw notFound('Demo sign-in is disabled.')
      const account = repos.users.findById(DEMO_ACCOUNTS[role])
      if (!account) throw notFound('The demo accounts are missing. Run "npm run db:seed" in server/.')
      return issueToken(account)
    },

    /** Returns the signed-in user for a bearer token, or undefined. */
    authenticate(token) {
      if (!token || token.length > 200) return undefined
      return repos.tokens.findUserByHash(hashToken(token), clock().toISOString())
    },

    logout(token) {
      if (token) repos.tokens.remove(hashToken(token))
    },
  }
}
