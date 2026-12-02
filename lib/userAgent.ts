/**
 * User-Agent for the site's server-side requests to MusicBrainz and the
 * other open APIs.
 *
 * The contact address is never committed: it comes from EARCLEF_CONTACT
 * (.env.local locally, the Netlify environment in production). Without it
 * the agent names the client and the site, which MusicBrainz accepts as
 * contact information.
 */
const SITE = 'https://earclef.com'
/** Printable ASCII only: anything else makes every fetch's header throw. */
const HEADER_SAFE = /^[\x20-\x7e]+$/

/** "Client/ver (https://earclef.com; contact)", or without the contact when none is set. */
export function userAgent(client: string, contact: string | undefined = process.env.EARCLEF_CONTACT): string {
  const who = contact?.trim() ?? ''
  return HEADER_SAFE.test(who) ? `${client} (${SITE}; ${who})` : `${client} (${SITE})`
}
