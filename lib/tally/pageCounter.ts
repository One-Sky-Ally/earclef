/**
 * Cloudflare's page counter as the browser knows it: the one script
 * that reports page views (loaded by components/PageViewCounter.tsx for
 * every browser but the owner's own). Once a page has loaded it, it
 * keeps reporting each page opened in that tab until the site is loaded
 * afresh — so a browser that has just become the owner's has to ask
 * whether it is still running. Reads the open page and the browser's
 * own storage; sends nothing.
 */
import { isOwnerBrowser } from '../curation/ownerClient'

export const COUNTER_SRC = 'https://static.cloudflareinsights.com/beacon.min.js'
/** The site's public id at Cloudflare Web Analytics; every visitor's browser is sent it. */
export const COUNTER_SETTINGS = '{"token": "252a789071474223901c377b799eef9d"}'

/** Whether this browser's page views are counted: everyone's but the owner's own. */
export function countsPageViews(): boolean {
  return !isOwnerBrowser()
}

/** Whether the page that is open now has loaded Cloudflare's counter. */
export function pageCounterRunning(): boolean {
  try {
    if (typeof document === 'undefined') return false
    return document.querySelector(`script[src="${COUNTER_SRC}"]`) !== null
  } catch {
    return false
  }
}

/**
 * Whether a browser that has just unlocked the Studio is still being
 * counted and must load the site afresh to stop. Only ever right after
 * the passcode was typed (so once, never in a loop), only when the
 * browser kept it (or the fresh load would lock the Studio again for
 * nothing), and only when the counter is running in this tab.
 */
export function stillCountedAfterUnlock(typedJustNow: boolean): boolean {
  return typedJustNow && isOwnerBrowser() && pageCounterRunning()
}
