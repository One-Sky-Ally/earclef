/**
 * Transactional email via the Resend HTTP API — plain fetch, no SDK.
 * Three sends to people exist, total: the magic link, the ~2-weeks-out
 * expiry reminder, and one gentle post-expiry note. That is the whole
 * email surface of the No-Inertia model; nothing here is a campaign.
 * The one other send goes to the site's owner, never to a visitor: the
 * weekly summary of anonymous totals (lib/report; Dec 4 2026). The
 * privacy page lists all four — change one, check the other.
 */

const RESEND_ENDPOINT = 'https://api.resend.com/emails'
/**
 * How long a send may take. Without a limit a stalled reply could hold
 * a scheduled function until the host stops it — and a weekly summary
 * that did go out would never be marked as sent, so it would go again.
 */
const SEND_TIMEOUT_MS = 10_000

export function emailConfigured(): boolean {
  return Boolean(process.env.RESEND_API_KEY)
}

function sender(): string {
  return process.env.EMAIL_FROM ?? 'Ear Clef <onboarding@resend.dev>'
}

interface Email {
  to: string
  subject: string
  text: string
  /** A visual version beside the plain text; the text is always sent. */
  html?: string
}

/**
 * What became of one post to Resend. "refused" is Resend saying no to
 * this message (a 4xx), so nothing went out; "unanswered" is silence,
 * a timeout or a failing Resend, when the email may have gone anyway.
 */
type Posted = 'sent' | 'refused' | 'unanswered'

const REFUSALS_FROM = 400
const REFUSALS_BELOW = 500

async function postEmail(args: Email): Promise<Posted> {
  const key = process.env.RESEND_API_KEY
  if (!key) return 'unanswered'
  try {
    const res = await fetch(RESEND_ENDPOINT, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${key}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: sender(),
        to: [args.to],
        subject: args.subject,
        text: args.text,
        ...(args.html ? { html: args.html } : {}),
      }),
      signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
    })
    if (res.ok) return 'sent'
    console.error('Resend send failed:', res.status, await res.text())
    return res.status >= REFUSALS_FROM && res.status < REFUSALS_BELOW ? 'refused' : 'unanswered'
  } catch (error) {
    console.error('Resend send failed:', error)
    return 'unanswered'
  }
}

async function sendEmail(args: Email): Promise<boolean> {
  return (await postEmail(args)) === 'sent'
}

export function sendMagicLink(args: {
  to: string
  /** Empty = a plain profile sign-in, not tied to an artist page. */
  artistName: string
  link: string
}): Promise<boolean> {
  return sendEmail({
    to: args.to,
    subject: args.artistName
      ? `Your sign-in link for ${args.artistName} on Ear Clef`
      : 'Your sign-in link for Ear Clef',
    text: [
      args.artistName
        ? `Here's your sign-in link for ${args.artistName}'s Universe:`
        : "Here's your sign-in link for Ear Clef:",
      '',
      args.link,
      '',
      'It works once and expires in 15 minutes.',
      "If you didn't request this, you can ignore it — nothing happens without the link.",
    ].join('\n'),
  })
}

export function sendExpiryReminder(args: {
  to: string
  artistName: string
  expiresOn: string
  renewLink: string
}): Promise<boolean> {
  return sendEmail({
    to: args.to,
    subject: `Your year with ${args.artistName} ends ${args.expiresOn}`,
    text: [
      `Your year inside ${args.artistName}'s Universe ends on ${args.expiresOn}.`,
      '',
      'Nothing renews on its own — no card is stored, and this is the only reminder.',
      'If you want another year, it takes one click:',
      '',
      args.renewLink,
      '',
      'And if not: thank you for this one.',
    ].join('\n'),
  })
}

export function sendExpiryFollowup(args: {
  to: string
  artistName: string
  renewLink: string
}): Promise<boolean> {
  return sendEmail({
    to: args.to,
    subject: `Your year with ${args.artistName} has ended`,
    text: [
      `Your year inside ${args.artistName}'s Universe has ended — as promised, nothing renewed by itself.`,
      '',
      'The door stays open. If you want back in, it takes one click:',
      '',
      args.renewLink,
      '',
      "Either way, this is the last note we'll send about it.",
    ].join('\n'),
  })
}

/**
 * The weekly summary of totals, to the owner's address from the
 * WEEKLY_REPORT_TO setting (lib/report/recipient.ts): the plain text
 * (lib/report/layout.ts) and, beside it, the same figures drawn
 * (lib/report/visual.ts).
 *
 * If Resend refuses it with its visual version, it is posted once
 * more as the plain text alone: the plain
 * summary is the email, and the drawing must never cost the owner it.
 * A post that got no answer is not repeated here — the email may have
 * gone out, and the Monday schedule has its own later tries.
 */
export async function sendOwnerSummary(args: Email): Promise<boolean> {
  const first = await postEmail(args)
  if (first === 'sent') return true
  if (first !== 'refused' || !args.html) return false
  console.error('Resend refused the weekly summary with its visual version; sending the plain text alone')
  const { to, subject, text } = args
  return (await postEmail({ to, subject, text })) === 'sent'
}
