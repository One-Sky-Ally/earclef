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

async function sendEmail(args: {
  to: string
  subject: string
  text: string
}): Promise<boolean> {
  const key = process.env.RESEND_API_KEY
  if (!key) return false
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
      }),
      signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
    })
    if (!res.ok) {
      console.error('Resend send failed:', res.status, await res.text())
      return false
    }
    return true
  } catch (error) {
    console.error('Resend send failed:', error)
    return false
  }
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
 * The weekly summary of totals (lib/report/layout.ts), to the owner's
 * address from the WEEKLY_REPORT_TO setting (lib/report/recipient.ts).
 */
export function sendOwnerSummary(args: {
  to: string
  subject: string
  text: string
}): Promise<boolean> {
  return sendEmail(args)
}
