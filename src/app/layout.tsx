import type { Metadata, Viewport } from 'next'
import { Barlow, Newsreader } from 'next/font/google'
import { Toaster } from 'sonner'
import { SiteFooter } from '@/components/site-footer'
import { SiteHeader } from '@/components/site-header'
import { SITE_NAME, SITE_TAGLINE, siteUrl } from '@/lib/site'
import './globals.css'

// Display serif for headings, a DIN-style sans for everything else.
const serif = Newsreader({
  variable: '--font-serif',
  subsets: ['latin', 'latin-ext'],
  weight: ['800'],
  display: 'swap',
})

const sans = Barlow({
  variable: '--font-sans',
  subsets: ['latin', 'latin-ext'],
  weight: ['400', '500', '600'],
  display: 'swap',
})

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl()),
  title: { default: `${SITE_NAME} · ${SITE_TAGLINE}`, template: `%s · ${SITE_NAME}` },
  description:
    'Offer a few times, share one link, and see when everyone can meet. Free group polls with no ads and no account needed to answer.',
  openGraph: { siteName: SITE_NAME, type: 'website' },
}

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: '#ffe88c',
  colorScheme: 'light',
}

export default function RootLayout({ children }: LayoutProps<'/'>) {
  return (
    <html lang="en" className={`${serif.variable} ${sans.variable}`}>
      <body>
        <div className="app">
          <a href="#main" className="skip-link">
            Skip to content
          </a>
          <SiteHeader />
          <main id="main">{children}</main>
          <SiteFooter />
        </div>
        <Toaster
          position="bottom-center"
          offset={24}
          mobileOffset={16}
          toastOptions={{ className: 'toast' }}
        />
      </body>
    </html>
  )
}
