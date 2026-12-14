// The product's name and address in one place, so renaming is a one-line change.
export const SITE_NAME = process.env.NEXT_PUBLIC_SITE_NAME || 'Overlap'

export const SITE_TAGLINE = 'Find a time that works for everyone.'

/** Absolute origin without a trailing slash, e.g. "https://overlap.example". */
export function siteUrl(): string {
  const explicit = process.env.NEXT_PUBLIC_SITE_URL || process.env.BETTER_AUTH_URL
  if (explicit) return explicit.replace(/\/+$/, '')
  // Vercel sets these for every deployment.
  if (process.env.VERCEL_ENV === 'production' && process.env.VERCEL_PROJECT_PRODUCTION_URL) {
    return `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
  }
  if (process.env.VERCEL_URL) return `https://${process.env.VERCEL_URL}`
  return `http://localhost:${process.env.PORT || 3000}`
}

export function pollUrl(id: string): string {
  return `${siteUrl()}/p/${id}`
}
