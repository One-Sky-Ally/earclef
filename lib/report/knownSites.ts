/**
 * The sending sites the weekly summary is willing to name.
 *
 * A sending site's name is whatever the visiting browser claimed, and
 * junk sites fake visits precisely so that their name lands in front of
 * a site's owner. On Dec 14, 2026 one such name in the email was enough
 * for the owner's security tool to call the whole email malware, and
 * Gmail had made every site name in it a link. So the summary never
 * prints a site's address again (owner, Dec 19 2026: "The weekly email
 * should never get flagged because of a site name in it. No site name
 * in the email should be clickable").
 *
 * A site on this list is shown by a plain label that is not an address
 * (`google`, "Google"). Every other site is counted and never named
 * (lib/report/summary.ts). To have a site named, add it here: nothing
 * else decides it. Pure.
 *
 * What may be listed: an address one organisation owns outright. A
 * platform whose pages are its own (Bandcamp, Substack, Tumblr, Medium)
 * is listed whole — the label says which platform a visit came from,
 * and since no name is printed a junk site gains nothing by claiming
 * one. An address under which anyone can put a site of their own
 * (netlify.app, github.io, blogspot.com) is never listed whole.
 */
import { GOOGLE_COUNTRY_ENDINGS } from './googleAddresses'

export interface KnownSite {
  /** Its label on a line of the plain summary: lower-case letters, digits and underscores. */
  key: string
  /** Its name in the visual version: plain words, never an address. */
  name: string
  /** Addresses it owns outright: each matches itself and everything under it. */
  domains?: readonly string[]
  /** Names matched exactly — phone apps name themselves backwards (com.google.android.gm). */
  hosts?: readonly string[]
}

export const KNOWN_SITES: readonly KnownSite[] = [
  // Search
  {
    key: 'google',
    name: 'Google',
    domains: ['google.com', ...GOOGLE_COUNTRY_ENDINGS.map((ending) => `google.${ending}`)],
    hosts: ['com.google.android.googlequicksearchbox'],
  },
  { key: 'bing', name: 'Bing', domains: ['bing.com'] },
  { key: 'duckduckgo', name: 'DuckDuckGo', domains: ['duckduckgo.com'] },
  { key: 'yahoo', name: 'Yahoo', domains: ['yahoo.com', 'yahoo.co.jp'] },
  { key: 'yandex', name: 'Yandex', domains: ['yandex.ru', 'yandex.com', 'ya.ru'] },
  { key: 'baidu', name: 'Baidu', domains: ['baidu.com'] },
  { key: 'ecosia', name: 'Ecosia', domains: ['ecosia.org'] },
  { key: 'brave_search', name: 'Brave Search', domains: ['search.brave.com'] },
  { key: 'startpage', name: 'Startpage', domains: ['startpage.com'] },
  { key: 'qwant', name: 'Qwant', domains: ['qwant.com'] },
  { key: 'kagi', name: 'Kagi', domains: ['kagi.com'] },
  { key: 'naver', name: 'Naver', domains: ['naver.com'] },
  // Assistants
  { key: 'chatgpt', name: 'ChatGPT', domains: ['chatgpt.com', 'chat.openai.com'] },
  { key: 'claude', name: 'Claude', domains: ['claude.ai'] },
  { key: 'perplexity', name: 'Perplexity', domains: ['perplexity.ai'] },
  { key: 'gemini', name: 'Gemini', domains: ['gemini.google.com'] },
  { key: 'copilot', name: 'Microsoft Copilot', domains: ['copilot.microsoft.com'] },
  // Mail
  { key: 'gmail', name: 'Gmail', domains: ['mail.google.com'], hosts: ['com.google.android.gm'] },
  {
    key: 'outlook_mail',
    name: 'Outlook mail',
    domains: ['outlook.live.com', 'outlook.office.com', 'outlook.office365.com'],
    hosts: ['com.microsoft.office.outlook'],
  },
  {
    key: 'yahoo_mail',
    name: 'Yahoo Mail',
    domains: ['mail.yahoo.com'],
    hosts: ['com.yahoo.mobile.client.android.mail'],
  },
  { key: 'proton_mail', name: 'Proton Mail', domains: ['mail.proton.me'] },
  // Social
  {
    key: 'facebook',
    name: 'Facebook',
    domains: ['facebook.com', 'fb.com', 'fb.me', 'messenger.com'],
    hosts: ['com.facebook.katana', 'com.facebook.orca'],
  },
  { key: 'instagram', name: 'Instagram', domains: ['instagram.com'], hosts: ['com.instagram.android'] },
  { key: 'threads', name: 'Threads', domains: ['threads.net', 'threads.com'], hosts: ['com.instagram.barcelona'] },
  { key: 'x_twitter', name: 'X (Twitter)', domains: ['twitter.com', 'x.com', 't.co'], hosts: ['com.twitter.android'] },
  { key: 'bluesky', name: 'Bluesky', domains: ['bsky.app'] },
  { key: 'mastodon', name: 'Mastodon', domains: ['mastodon.social'] },
  { key: 'reddit', name: 'Reddit', domains: ['reddit.com', 'redd.it'], hosts: ['com.reddit.frontpage'] },
  { key: 'youtube', name: 'YouTube', domains: ['youtube.com', 'youtu.be'], hosts: ['com.google.android.youtube'] },
  { key: 'linkedin', name: 'LinkedIn', domains: ['linkedin.com', 'lnkd.in'], hosts: ['com.linkedin.android'] },
  { key: 'pinterest', name: 'Pinterest', domains: ['pinterest.com', 'pin.it'], hosts: ['com.pinterest'] },
  { key: 'tiktok', name: 'TikTok', domains: ['tiktok.com'] },
  { key: 'whatsapp', name: 'WhatsApp', domains: ['whatsapp.com', 'wa.me'], hosts: ['com.whatsapp'] },
  { key: 'telegram', name: 'Telegram', domains: ['t.me', 'telegram.org'], hosts: ['org.telegram.messenger'] },
  {
    key: 'discord',
    name: 'Discord',
    domains: ['discord.com', 'discord.gg', 'discordapp.com'],
    hosts: ['com.discord'],
  },
  { key: 'slack', name: 'Slack', domains: ['slack.com'], hosts: ['com.slack'] },
  { key: 'tumblr', name: 'Tumblr', domains: ['tumblr.com'] },
  { key: 'hacker_news', name: 'Hacker News', domains: ['news.ycombinator.com'] },
  { key: 'substack', name: 'Substack', domains: ['substack.com'] },
  { key: 'medium', name: 'Medium', domains: ['medium.com'] },
  // Music and reference
  { key: 'bandcamp', name: 'Bandcamp', domains: ['bandcamp.com'] },
  { key: 'musicbrainz', name: 'MusicBrainz', domains: ['musicbrainz.org'] },
  { key: 'discogs', name: 'Discogs', domains: ['discogs.com'] },
  { key: 'rate_your_music', name: 'Rate Your Music', domains: ['rateyourmusic.com'] },
  { key: 'last_fm', name: 'Last FM', domains: ['last.fm'] },
  { key: 'soundcloud', name: 'SoundCloud', domains: ['soundcloud.com'] },
  { key: 'spotify', name: 'Spotify', domains: ['spotify.com'] },
  { key: 'apple_music', name: 'Apple Music', domains: ['music.apple.com'] },
  { key: 'deezer', name: 'Deezer', domains: ['deezer.com'] },
  { key: 'wikipedia', name: 'Wikipedia', domains: ['wikipedia.org'] },
  { key: 'github', name: 'GitHub', domains: ['github.com'] },
  // Ear Clef itself, and the dashboard it is run from
  { key: 'ear_clef', name: "Ear Clef's own addresses", domains: ['earclef.com'], hosts: ['earclef.netlify.app'] },
  { key: 'netlify', name: 'Netlify', domains: ['app.netlify.com'] },
]

/** Checked before anything else: a letter that only looks plain (the Kelvin sign) is not one. */
const PLAIN_LETTERS = /^[A-Za-z0-9.-]+$/
const HOST_SHAPE = /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+$/
const LONGEST_HOST = 253
/** An address written out in full ends with a dot: the same address. */
const CLOSING_DOT = /\.$/

// Maps, not objects: "constructor" is a possible name, and every object answers to it.
const NAME_BY_KEY: ReadonlyMap<string, string> = new Map(
  KNOWN_SITES.map((site) => [site.key, site.name]),
)
const KEY_BY_HOST: ReadonlyMap<string, string> = new Map(
  KNOWN_SITES.flatMap((site) => (site.hosts ?? []).map((host) => [host, site.key] as const)),
)
const KEY_BY_DOMAIN: ReadonlyMap<string, string> = new Map(
  KNOWN_SITES.flatMap((site) => (site.domains ?? []).map((domain) => [domain, site.key] as const)),
)

/** The address itself, then each address it sits under: a.b.c, b.c, c. */
function withParents(host: string): string[] {
  const labels = host.split('.')
  return labels.map((_, index) => labels.slice(index).join('.'))
}

/** The label of the known site this address belongs to; null for every other site. */
export function knownSiteKey(host: string): string | null {
  if (host.length > LONGEST_HOST || !PLAIN_LETTERS.test(host)) return null
  const lower = host.toLowerCase().replace(CLOSING_DOT, '')
  if (!HOST_SHAPE.test(lower)) return null
  // Longest first, so the closest match wins: mail.google.com is Gmail before it is Google.
  const owner = withParents(lower).find((address) => KEY_BY_DOMAIN.has(address))
  return KEY_BY_HOST.get(lower) ?? (owner ? (KEY_BY_DOMAIN.get(owner) ?? null) : null)
}

/** A known site's name as a person would say it; null for anything that is not one of its labels. */
export function knownSiteName(key: string): string | null {
  return NAME_BY_KEY.get(key) ?? null
}
