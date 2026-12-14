'use client'

import { useRef, useState } from 'react'
import { CheckIcon, CopyIcon } from './icons'
import styles from './share-link.module.css'

/** The poll's address with a one-tap copy button. */
export function ShareLink({ url }: { url: string }) {
  const [copied, setCopied] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)

  async function copy() {
    try {
      await navigator.clipboard.writeText(url)
    } catch {
      // Older browsers and insecure origins: fall back to selecting the text.
      input.current?.select()
      document.execCommand?.('copy')
    }
    setCopied(true)
    clearTimeout(timer.current)
    timer.current = setTimeout(() => setCopied(false), 2000)
  }

  return (
    <div className={styles.share}>
      <input
        ref={input}
        className={styles.url}
        value={url}
        readOnly
        aria-label="Link to this poll"
        onFocus={(event) => event.currentTarget.select()}
      />
      <button type="button" className={`btn btn-sm btn-primary ${styles.copy}`} onClick={copy}>
        <span className="btn-labels">
          <span data-hidden={copied} className={styles.label}>
            <CopyIcon size={18} /> Copy link
          </span>
          <span data-hidden={!copied} className={styles.label}>
            <CheckIcon size={18} /> Copied
          </span>
        </span>
        <span className="visually-hidden" aria-live="polite">
          {copied ? 'Link copied' : ''}
        </span>
      </button>
    </div>
  )
}
