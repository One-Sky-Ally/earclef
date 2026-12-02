/**
 * User-Agent for the research scripts' requests to MusicBrainz, Wikipedia
 * and the other open APIs.
 *
 * The contact address is never committed: it comes from EARCLEF_CONTACT,
 * the environment first and then .env.local (the way OWNER_KEY is read).
 * Only that one key is read; nothing else from .env.local reaches the
 * script. Without a contact the agent names the client and the site,
 * which MusicBrainz accepts as contact information.
 */
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const SITE = 'https://earclef.com'
const ENV_PATH = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '.env.local')
const CONTACT_LINE = /^EARCLEF_CONTACT=(.*)$/
/** Printable ASCII only: anything else makes every fetch's header throw. */
const HEADER_SAFE = /^[\x20-\x7e]+$/

function clean(value) {
  const trimmed = (value ?? '').trim().replace(/^(["'])(.*)\1$/, '$2').trim()
  return HEADER_SAFE.test(trimmed) ? trimmed : null
}

/** The contact from the environment, else from the .env.local text, else null. */
export function contactFrom(env, envFileText) {
  const fromEnv = clean(env.EARCLEF_CONTACT)
  if (fromEnv) return fromEnv
  for (const line of (envFileText ?? '').split('\n')) {
    const match = line.trim().match(CONTACT_LINE)
    if (match) return clean(match[1])
  }
  return null
}

function readEnvFile(envPath) {
  try {
    return existsSync(envPath) ? readFileSync(envPath, 'utf8') : null
  } catch {
    return null
  }
}

/** "Client/ver (https://earclef.com; contact)", or without the contact when none is set. */
export function userAgent(client, { env = process.env, envPath = ENV_PATH } = {}) {
  const contact = contactFrom(env, readEnvFile(envPath))
  return contact ? `${client} (${SITE}; ${contact})` : `${client} (${SITE})`
}
