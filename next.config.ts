import type { NextConfig } from 'next'
import { siteUrl } from './src/lib/site'

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,

  // Sign-in is tied to one address. In production, the vercel.app names the
  // deployment is also reachable under are sent on to it. Other custom
  // domains are left alone: those are redirected in Vercel's domain settings,
  // and a second redirect here could chase its tail.
  async redirects() {
    if (process.env.VERCEL_ENV !== 'production') return []
    const canonical = siteUrl()
    return [
      {
        source: '/:path*',
        has: [{ type: 'host', value: '.*\\.vercel\\.app' }],
        // A regular expression matched against the host name without its port.
        missing: [{ type: 'host', value: new URL(canonical).hostname.replace(/[.]/g, '\\.') }],
        destination: `${canonical}/:path*`,
        permanent: false,
      },
    ]
  },
}

export default nextConfig
