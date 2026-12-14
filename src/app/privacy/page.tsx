import type { Metadata } from 'next'
import { SITE_NAME } from '@/lib/site'
import styles from './page.module.css'

export const metadata: Metadata = {
  title: 'Privacy',
  description: `What ${SITE_NAME} stores, why, and how to remove it.`,
}

const contact = process.env.NEXT_PUBLIC_CONTACT_EMAIL

export default function PrivacyPage() {
  return (
    <>
      <section className="band">
        <div className="container container-narrow stack">
          <h1 className="display display-lg">Privacy</h1>
          <p className="lede">What this site stores, why, and how to remove it.</p>
        </div>
      </section>
      <section className="sheet">
        <div className={`container container-narrow ${styles.prose}`}>
          <h2 className="display display-md display-ink">If you create a poll</h2>
          <p>
            We store the poll itself (title, description, place and times), your name and your email address. Your name
            is shown on the poll. Your email address is never shown to anyone: it is used to recognise you when you sign
            in to change the poll and, where email is switched on, to send you the link to it and a note each time someone
            new answers.
          </p>

          <h2 className="display display-md display-ink">If you answer a poll</h2>
          <p>
            We store the name you type and the times you tick. Both are visible to everyone who has the link. If you add
            an email address it is stored with your answer, never shown to anyone, and used only to send you a
            confirmation of what you answered.
          </p>

          <h2 className="display display-md display-ink">If you sign in</h2>
          <p>
            Signing in with Google or Apple gives us your name, your email address and, if you have one, the address of
            your profile picture. We use the email address to find the polls you created. We never see your password and
            we do not post or read anything in your account. We do not keep a record of where you signed in from.
          </p>

          <h2 className="display display-md display-ink">Cookies</h2>
          <p>
            Only the ones the site needs to work: one that keeps you signed in, one per poll that lets this browser
            change the answer it gave, one per poll you create that lets this browser show you its link to share, and
            one that remembers your time zone. There are no advertising or analytics cookies.
          </p>

          <h2 className="display display-md display-ink">Keeping the site usable</h2>
          <p>
            To slow down spam we count recent requests against a scrambled form of your network address. The counts are
            short-lived and cannot be turned back into the address.
          </p>

          <h2 className="display display-md display-ink">Removing your data</h2>
          <p>
            While a poll is open you can remove your answer on the poll&rsquo;s page, from the same browser you
            answered in or through the link in your confirmation email. The organizer can remove any answer, and can
            delete the poll, which deletes every answer with it.
            {contact ? (
              <>
                {' '}
                For anything else, write to <a href={`mailto:${contact}`}>{contact}</a>.
              </>
            ) : null}
          </p>

          <h2 className="display display-md display-ink">Who else handles it</h2>
          <p>
            The site runs on a hosting provider and a database provider, and uses an email delivery service when email is
            switched on. They process the data above on our behalf. Nothing is sold or shared for advertising.
          </p>
        </div>
      </section>
    </>
  )
}
