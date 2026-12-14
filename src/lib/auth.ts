import 'server-only'
import { betterAuth } from 'better-auth'
import { nextCookies } from 'better-auth/next-js'
import { importPKCS8, SignJWT } from 'jose'
import { getPool } from './db'
import { SITE_NAME, siteUrl } from './site'

const env = process.env

/** Which ways of signing in are switched on, decided by the environment. */
export const signInMethods = {
  google: Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET),
  apple: Boolean(env.APPLE_CLIENT_ID && env.APPLE_TEAM_ID && env.APPLE_KEY_ID && env.APPLE_PRIVATE_KEY),
  // A local shortcut for development and tests. It can never be on in a
  // production build, whatever the environment says.
  dev: env.NODE_ENV !== 'production' && env.DEV_LOGIN === '1',
}

/** Apple users who hide their address get this stand-in; it never owns a poll by email. */
export const APPLE_PLACEHOLDER_DOMAIN = 'apple.placeholder.invalid'

/**
 * Apple has no static client secret: it wants a short-lived token signed with
 * the key from the developer account. Minting it here, per server start, means
 * nobody has to rotate a secret by hand every six months.
 */
async function appleClientSecret(): Promise<string> {
  const pem = env.APPLE_PRIVATE_KEY!.replace(/\\n/g, '\n')
  const key = await importPKCS8(pem, 'ES256')
  const now = Math.floor(Date.now() / 1000)
  return new SignJWT({})
    .setProtectedHeader({ alg: 'ES256', kid: env.APPLE_KEY_ID! })
    .setIssuer(env.APPLE_TEAM_ID!)
    .setSubject(env.APPLE_CLIENT_ID!)
    .setAudience('https://appleid.apple.com')
    .setIssuedAt(now)
    .setExpirationTime(now + 150 * 24 * 60 * 60)
    .sign(key)
}

function createAuth() {
  return betterAuth({
    appName: SITE_NAME,
    baseURL: siteUrl(),
    database: getPool(),
    telemetry: { enabled: false },
    session: {
      expiresIn: 60 * 60 * 24 * 30,
      updateAge: 60 * 60 * 24,
      // A short signed copy of the session in the cookie spares a query per page.
      cookieCache: { enabled: true, maxAge: 5 * 60 },
    },
    account: {
      // Accounts with the same address are joined only when the provider
      // signing in vouches for that address itself.
      accountLinking: { enabled: true },
      // Provider tokens are not used after sign-in; keep them unreadable at rest.
      encryptOAuthTokens: true,
    },
    // Nothing here needs to know where or with what someone signed in.
    databaseHooks: {
      session: { create: { before: async () => ({ data: { ipAddress: '', userAgent: '' } }) } },
    },
    emailAndPassword: { enabled: signInMethods.dev },
    socialProviders: {
      ...(signInMethods.google && {
        google: {
          clientId: env.GOOGLE_CLIENT_ID!,
          clientSecret: env.GOOGLE_CLIENT_SECRET!,
          prompt: 'select_account' as const,
        },
      }),
      ...(signInMethods.apple && {
        apple: async () => ({
          clientId: env.APPLE_CLIENT_ID!,
          clientSecret: await appleClientSecret(),
          mapProfileToUser: (profile: { email?: string; sub: string }) => ({
            email: profile.email ?? `${profile.sub}@${APPLE_PLACEHOLDER_DOMAIN}`,
          }),
        }),
      }),
    },
    // Apple posts its answer back from its own origin.
    trustedOrigins: signInMethods.apple ? ['https://appleid.apple.com'] : [],
    plugins: [nextCookies()], // keep last: it lets server actions set cookies
  })
}

type Auth = ReturnType<typeof createAuth>

const globalForAuth = globalThis as unknown as { __pollAuth?: Auth }

/** Created on first use so that a build without a database still succeeds. */
export function getAuth(): Auth {
  globalForAuth.__pollAuth ??= createAuth()
  return globalForAuth.__pollAuth
}
