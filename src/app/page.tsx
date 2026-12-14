import Link from 'next/link'
import { CheckIcon, CopyIcon } from '@/components/icons'
import styles from './page.module.css'

// The landing page is fully static: it is prerendered and served from the CDN.
export default function HomePage() {
  return (
    <>
      <section className={styles.hero}>
        <div className={`container ${styles.heroInner}`}>
          <div className={styles.heroCopy}>
            <h1 className="display display-xl">Find a time that works for everyone.</h1>
            <p className="lede">
              Offer a few times, share one link, and see where everyone overlaps. Free, with no ads and no
              account needed to answer.
            </p>
            <div className={styles.heroActions}>
              <Link href="/new" className="btn btn-primary">
                Create a poll
              </Link>
              <a href="#how" className="btn">
                How it works
              </a>
            </div>
          </div>
          <HeroVignette />
        </div>
      </section>

      <section id="how" className={`sheet ${styles.how}`}>
        <div className="container">
          <h2 className="display display-lg display-ink">Three steps, one link.</h2>
          <ol className={styles.steps}>
            <li className={styles.step}>
              <div className={styles.stepArt} aria-hidden="true">
                <MiniCalendar />
              </div>
              <div className={styles.stepText}>
                <h3 className="display display-md display-ink">Offer some times</h3>
                <p>Tap the days that could work and add one or more times to each.</p>
              </div>
            </li>
            <li className={styles.step}>
              <div className={styles.stepArt} aria-hidden="true">
                <div className={styles.linkPill}>
                  <span>overlap/p/k7m2xq</span>
                  <span className={styles.linkCopy}>
                    <CopyIcon size={16} />
                  </span>
                </div>
              </div>
              <div className={styles.stepText}>
                <h3 className="display display-md display-ink">Share the link</h3>
                <p>Send it however you like. People add their name and tick what suits them.</p>
              </div>
            </li>
            <li className={styles.step}>
              <div className={styles.stepArt} aria-hidden="true">
                <Tally />
              </div>
              <div className={styles.stepText}>
                <h3 className="display display-md display-ink">See the overlap</h3>
                <p>The time most people can make rises to the top. Pick it and you are done.</p>
              </div>
            </li>
          </ol>

          <div className={styles.promises}>
            <h2 className="display display-lg display-ink">Kept simple on purpose.</h2>
            <ul className={styles.pills}>
              <li className={`${styles.pill} ${styles.pillSky}`}>No ads</li>
              <li className={`${styles.pill} ${styles.pillButter}`}>No tracking</li>
              <li className={`${styles.pill} ${styles.pillInk}`}>No account to answer</li>
              <li className={`${styles.pill} ${styles.pillRed}`}>No paywall</li>
              <li className={`${styles.pill} ${styles.pillSky}`}>Times in your own zone</li>
              <li className={`${styles.pill} ${styles.pillButter}`}>Works on any phone</li>
            </ul>
          </div>
        </div>
      </section>

      <section className={styles.closing}>
        <div className={`container ${styles.closingInner}`}>
          <h2 className="display display-lg">Ready when you are.</h2>
          <p className="lede">It takes about a minute, and your first poll does not need an account.</p>
          <Link href="/new" className="btn btn-primary">
            Create a poll
          </Link>
        </div>
      </section>
    </>
  )
}

const people = [
  { name: 'Ada', picks: [true, true, false] },
  { name: 'Grace', picks: [false, true, true] },
  { name: 'Linus', picks: [true, true, false] },
  { name: 'Margaret', picks: [false, true, true] },
]

const days = [
  { weekday: 'Mon', day: '14', time: '10:00' },
  { weekday: 'Tue', day: '15', time: '14:00' },
  { weekday: 'Thu', day: '17', time: '09:30' },
]

/** A decorative mock of a finished poll. Hidden from assistive technology. */
function HeroVignette() {
  return (
    <div className={styles.vignette} aria-hidden="true">
      <div className={styles.keys}>
        <span className={styles.key}>Pick</span>
        <span className={styles.plus}>+</span>
        <span className={styles.key}>Share</span>
        <span className={styles.plus}>+</span>
        <span className={styles.key}>Meet</span>
      </div>
      <div className={styles.mock}>
        <div className={styles.mockBar}>
          <span />
          <span />
          <span />
          <strong>Team lunch</strong>
        </div>
        <div className={styles.mockGrid}>
          <span />
          {days.map((d, i) => (
            <div key={d.day} className={styles.mockDay} data-best={i === 1}>
              <small>{d.weekday}</small>
              <b>{d.day}</b>
              <small>{d.time}</small>
            </div>
          ))}
          {people.map((person) => (
            <div key={person.name} className={styles.mockRow}>
              <span className={styles.mockName}>{person.name}</span>
              {person.picks.map((yes, i) => (
                <span key={i} className={styles.mockCell} data-best={i === 1}>
                  <span className={styles.mockTick} data-yes={yes}>
                    {yes ? <CheckIcon size={14} /> : null}
                  </span>
                </span>
              ))}
            </div>
          ))}
        </div>
        <div className={styles.mockBadge}>Everyone can make Tuesday</div>
      </div>
    </div>
  )
}

function MiniCalendar() {
  const picked = new Set([9, 10, 12])
  return (
    <div className={styles.miniCal}>
      {Array.from({ length: 21 }, (_, i) => (
        <span key={i} data-picked={picked.has(i)} />
      ))}
    </div>
  )
}

function Tally() {
  const columns = [2, 4, 1]
  return (
    <div className={styles.tally}>
      {columns.map((count, i) => (
        <div key={i} className={styles.tallyCol} data-best={count === 4}>
          {Array.from({ length: count }, (_, j) => (
            <span key={j}>
              <CheckIcon size={14} />
            </span>
          ))}
        </div>
      ))}
    </div>
  )
}
