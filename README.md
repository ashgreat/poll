# Overlap

A small, free group-scheduling site. Offer a few time slots across one or more
days, share one link, and see which times work for everyone.

- **Organizers** create a poll by typing a title, the times on offer, their
  name and their email address. No account is needed to create one.
- **Participants** open the link, type their name and tick every time they can
  make. An email address is optional and only used to send them a confirmation.
- **Changing a poll** (edit, close, pick the final time, reopen, delete, remove
  an answer) needs a sign-in with **Google** or **Apple**. You are recognised as
  the organizer when the verified email address of that account matches the
  address the poll was created with.

The name "Overlap" is a placeholder; set `NEXT_PUBLIC_SITE_NAME` to rename it.

## How it is built

| Piece | Choice |
| --- | --- |
| Framework | Next.js 16 (App Router, Cache Components), React 19, TypeScript |
| Database | Postgres through `pg`. On Vercel: Neon from the Marketplace (free tier) |
| Sign-in | Better Auth with Google and Apple |
| Email (optional) | Resend, called over HTTPS |
| Styling | Plain CSS with CSS Modules; tokens in `src/app/globals.css`; rules in `DESIGN.md` |

There is no ORM. The schema lives in `migrations/*.sql` and is applied by
`scripts/migrate.mjs`, which `npm run build` runs before every build.

## Run it locally

You need Node 22 or newer and a Postgres database.

```bash
npm install
```

```bash
cp .env.example .env.local
```

Put your database address in `.env.local` as `DATABASE_URL`, then:

```bash
npm run db:migrate
```

```bash
npm run dev
```

Open http://localhost:3000. Creating and answering polls works straight away.

To try the organizer features without setting up Google or Apple, add
`DEV_LOGIN=1` to `.env.local`. The sign-in page then offers "Sign in as any
email". This shortcut is ignored in production builds.

## Deploy on Vercel

1. **Import the repository** in Vercel. The defaults are right (Next.js, `npm run build`).
2. **Add a database.** In the project, open *Storage*, create a **Neon** Postgres
   database and connect it to the project. Vercel adds `DATABASE_URL` and
   `DATABASE_URL_UNPOOLED` for you. The tables are created during the next build.
3. **Add the secret for sessions.** In *Settings → Environment Variables* add
   `BETTER_AUTH_SECRET` with a long random value:

   ```bash
   openssl rand -base64 32
   ```

4. **Set up sign-in** (below) and, if you want confirmation emails, **email**.
5. **Redeploy** so the new variables take effect.

If you use your own domain, also set `NEXT_PUBLIC_SITE_URL` (for example
`https://polls.example.com`). It is the address used in shared links, emails
and sign-in callbacks. Without it the site uses the project's production
domain as Vercel reports it.

Sign-in only works on that one address. In production the project's
`vercel.app` addresses redirect to it automatically. If you attach more than
one custom domain, make the others redirect to the main one in Vercel's
*Domains* settings, and use the main one for `NEXT_PUBLIC_SITE_URL`.

**Preview deployments** do not run migrations, because a preview normally
shares the production database and a branch's schema change should not reach
it before the branch is merged. If your previews have their own database
(Neon branching), set `MIGRATE_ON_PREVIEW=1` for the Preview environment.
Sign-in with Google or Apple does not work on preview addresses.

### Google sign-in

1. In the [Google Cloud console](https://console.cloud.google.com/) create a
   project, then *APIs & Services → OAuth consent screen* (External).
2. *Credentials → Create credentials → OAuth client ID → Web application*.
3. Authorized redirect URIs:
   - `https://YOUR-DOMAIN/api/auth/callback/google`
   - `http://localhost:3000/api/auth/callback/google` (for local development)
4. Copy the client ID and secret into `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`.

### Apple sign-in

Apple requires a paid Apple Developer Program membership and a real HTTPS
domain. It does not work on `localhost` or on Vercel preview addresses.

1. *Certificates, Identifiers & Profiles → Identifiers*: create an **App ID**
   with "Sign in with Apple" switched on.
2. Create a **Services ID** (this is the `APPLE_CLIENT_ID`), enable "Sign in
   with Apple" on it, and configure:
   - Domain: `YOUR-DOMAIN`
   - Return URL: `https://YOUR-DOMAIN/api/auth/callback/apple`
3. *Keys*: create a key with "Sign in with Apple" and download the `.p8` file.
4. Set these variables:
   - `APPLE_CLIENT_ID`: the Services ID, for example `com.example.polls.web`
   - `APPLE_TEAM_ID`: your ten-character team ID
   - `APPLE_KEY_ID`: the ID of the key you created
   - `APPLE_PRIVATE_KEY`: the full contents of the `.p8` file

The site signs the short-lived client secret Apple wants from that key itself,
so there is nothing to regenerate every six months.

People who pick "Hide My Email" on Apple's screen are signed in, but cannot be
matched to polls created by typing an address. The sign-in page tells them to
choose "Share My Email".

### Email (optional)

Without email the site works the same; it just never asks participants for an
address and sends nothing.

1. Create a [Resend](https://resend.com/) account and verify a sending domain.
   (Without a verified domain Resend only delivers to your own address.)
2. Set `RESEND_API_KEY` and `EMAIL_FROM`, for example `Overlap <polls@example.com>`.

Emails sent:

- to the organizer, the poll link when the poll is created;
- to the organizer, a note each time someone new answers, with their name and
  the times they ticked. Changes to an existing answer and the organizer's own
  answer send nothing. These notes are capped at 20 an hour per poll and 30 a
  day per address; the last one before a cap says they are pausing. Answers
  past a cap are saved as usual, just not emailed;
- to participants who gave an address, a confirmation with a "change your
  answer" link. Nothing else is ever sent to a participant.

## Environment variables

| Variable | Needed | Purpose |
| --- | --- | --- |
| `DATABASE_URL` | yes | Postgres connection string (pooled on Neon) |
| `DATABASE_URL_UNPOOLED` | no | Direct connection, used for migrations when present |
| `BETTER_AUTH_SECRET` | yes, in production | Signs session cookies |
| `NEXT_PUBLIC_SITE_URL` | with a custom domain | Public address of the site, no trailing slash |
| `BETTER_AUTH_URL` | no | Used as the site address if `NEXT_PUBLIC_SITE_URL` is not set |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | for Google sign-in | |
| `APPLE_CLIENT_ID`, `APPLE_TEAM_ID`, `APPLE_KEY_ID`, `APPLE_PRIVATE_KEY` | for Apple sign-in | |
| `RESEND_API_KEY`, `EMAIL_FROM` | for email | |
| `NEXT_PUBLIC_SITE_NAME` | no | Product name, default `Overlap` |
| `NEXT_PUBLIC_CONTACT_EMAIL` | no | Shown on the privacy page |
| `DEV_LOGIN` | no | `1` enables "sign in as any email" outside production |
| `DISABLE_RATE_LIMITS` | no | `1` switches the spam limits off outside production (for tests) |
| `MIGRATE_ON_PREVIEW` | no | `1` lets Vercel preview builds run migrations (only with a separate preview database) |

## Commands

| Command | What it does |
| --- | --- |
| `npm run dev` | Development server |
| `npm run build` | Applies migrations (if a database is configured), then builds |
| `npm run db:migrate` | Applies migrations only |
| `npm run lint` / `npm run typecheck` | ESLint / TypeScript (generates Next's route types first) |
| `npm test` | Unit tests (Vitest) |
| `npm run test:e2e` | Browser tests (Playwright) against the dev server and your local database |

The browser tests create and delete real polls in the database from
`.env.local`, so point that at a development database.

## Limits and safeguards

- 60 time slots per poll, 300 answers per poll.
- Creating polls, answering and sending email are rate-limited per network
  address; email is also capped per recipient.
- Poll links are unguessable 12-character ids and are marked `noindex`.
- A participant can change or remove their own answer from the browser they
  answered in, or through the link in their confirmation email.
- Email addresses are never shown on a poll.

## Notes on Vercel's free plan

The Hobby plan is for personal, non-commercial use. Everything here fits it:
there are no scheduled jobs, and the database and email providers have free
tiers that are ample for a small site.
