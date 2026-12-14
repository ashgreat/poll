import type { NextConfig } from 'next'
import { siteUrl } from './src/lib/site'

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,

  // In production the site answers on one address only. Sign-in is tied to
  // that address, so any other name the deployment is reachable under (an
  // old vercel.app address after a custom domain was added, say) is sent on.
  async redirects() {
    if (process.env.VERCEL_ENV !== 'production') return []
    const canonical = siteUrl()
    return [
      {
        source: '/:path*',
        missing: [{ type: 'host', value: new URL(canonical).host }],
        destination: `${canonical}/:path*`,
        permanent: false,
      },
    ]
  },
}

export default nextConfig
