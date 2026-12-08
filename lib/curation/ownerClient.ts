/**
 * Client-side owner-mode helpers. The key in localStorage only decides
 * which UI renders — every write is re-validated server-side against
 * OWNER_KEY, so a forged localStorage entry buys nothing.
 */

const STORAGE_KEY = 'earclef-owner-key'

export function getOwnerKey(): string | null {
  if (typeof window === 'undefined') return null
  try {
    return window.localStorage.getItem(STORAGE_KEY)
  } catch {
    return null
  }
}

/**
 * Whether this browser is the owner's: one where the Studio has been
 * unlocked, so it holds the passcode. Such a browser leaves itself out
 * of the site's counts (owner, Dec 7 2026: "exclude my own visits and
 * interactions from the analytics") — it sends no play, save or share
 * (lib/tally/beacon.ts) and does not load Cloudflare's page counter
 * (components/PageViewCounter.tsx). The answer stays in the browser:
 * nothing is sent anywhere to say whose it is.
 */
export function isOwnerBrowser(): boolean {
  return Boolean(getOwnerKey())
}

export function setOwnerKey(key: string): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, key)
  } catch {
    // Private-mode storage failures just mean owner mode won't persist.
  }
}

export function clearOwnerKey(): void {
  try {
    window.localStorage.removeItem(STORAGE_KEY)
  } catch {
    // Nothing to clear.
  }
}
