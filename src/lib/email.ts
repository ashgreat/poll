import 'server-only'
import { SITE_NAME } from './site'

// Email is optional. Without RESEND_API_KEY and EMAIL_FROM the site works the
// same, it just never asks voters for an address and sends nothing.
export function emailEnabled(): boolean {
  return Boolean(process.env.RESEND_API_KEY && process.env.EMAIL_FROM)
}

export type Message = { to: string; subject: string; heading: string; lines: string[]; list?: string[]; closing?: string[]; action?: { label: string; url: string }; footer?: string }

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

// Header values must never carry line breaks taken from user input.
function headerSafe(value: string): string {
  return value.replace(/[\r\n\p{Zl}\p{Zp}]+/gu, ' ').slice(0, 200)
}

function renderText(message: Message): string {
  const parts = [message.heading, '', ...message.lines]
  if (message.list?.length) parts.push('', ...message.list.map((item) => `  • ${item}`))
  if (message.closing?.length) parts.push('', ...message.closing)
  if (message.action) parts.push('', `${message.action.label}: ${message.action.url}`)
  parts.push('', '—', message.footer ?? `Sent by ${SITE_NAME}. You are receiving this because your address was entered on a poll.`)
  return parts.join('\n')
}

function renderHtml(message: Message): string {
  const ink = '#4a1f1c'
  const paragraphs = message.lines
    .map((line) => `<p style="margin:0 0 12px;font-size:16px;line-height:1.5;color:${ink}">${escapeHtml(line)}</p>`)
    .join('')
  const list = message.list?.length
    ? `<ul style="margin:4px 0 16px;padding-left:20px;font-size:16px;line-height:1.6;color:${ink}">${message.list
        .map((item) => `<li>${escapeHtml(item)}</li>`)
        .join('')}</ul>`
    : ''
  const closing = (message.closing ?? [])
    .map((line) => `<p style="margin:0 0 12px;font-size:16px;line-height:1.5;color:${ink}">${escapeHtml(line)}</p>`)
    .join('')
  const action = message.action
    ? `<p style="margin:20px 0 8px"><a href="${escapeHtml(message.action.url)}" style="display:inline-block;background:#c8281f;color:#ffffff;text-decoration:none;font-size:16px;padding:12px 24px;border-radius:999px">${escapeHtml(message.action.label)}</a></p>
       <p style="margin:0 0 12px;font-size:13px;line-height:1.5;color:#7a5a55;word-break:break-all">${escapeHtml(message.action.url)}</p>`
    : ''
  const footer = escapeHtml(
    message.footer ?? `Sent by ${SITE_NAME}. You are receiving this because your address was entered on a poll.`,
  )
  return `<!doctype html><html><body style="margin:0;padding:24px;background:#fdf6e3;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif">
<div style="max-width:520px;margin:0 auto;background:#ffffff;border-radius:16px;padding:28px">
<h1 style="margin:0 0 16px;font-family:Georgia,'Times New Roman',serif;font-size:24px;line-height:1.2;color:#c8281f">${escapeHtml(message.heading)}</h1>
${paragraphs}${list}${closing}${action}
<p style="margin:24px 0 0;padding-top:16px;border-top:1px solid #f0e4c8;font-size:13px;line-height:1.5;color:#7a5a55">${footer}</p>
</div></body></html>`
}

/** Sends one email through Resend. Never throws: email must not break a vote. */
export async function sendEmail(message: Message): Promise<boolean> {
  if (!emailEnabled()) return false
  try {
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: process.env.EMAIL_FROM,
        to: [message.to],
        subject: headerSafe(message.subject),
        text: renderText(message),
        html: renderHtml(message),
      }),
      signal: AbortSignal.timeout(8_000),
    })
    if (!response.ok) {
      console.error('email: send failed', response.status, (await response.text()).slice(0, 300))
      return false
    }
    return true
  } catch (error) {
    console.error('email: send failed', error)
    return false
  }
}
