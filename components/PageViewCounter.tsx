'use client'

import { useSyncExternalStore } from 'react'
import Script from 'next/script'
import { COUNTER_SETTINGS, COUNTER_SRC, countsPageViews } from '@/lib/tally/pageCounter'

/** Whose browser this is does not change while a page is open: there is nothing to listen for. */
const nothingToWatch = () => () => {}
/** On the server no browser has answered yet, so the counter waits for the browser itself. */
const notKnownYet = () => false

/**
 * Cloudflare Web Analytics — cookieless aggregate page stats, disclosed
 * on /privacy. afterInteractive: never blocks rendering or hydration.
 *
 * It is the visitor's browser that reports a page view to Cloudflare, so
 * the owner's own browser (lib/curation/ownerClient.ts isOwnerBrowser)
 * is left out by never loading the counter there. Decided when the
 * site loads: a browser that unlocks the Studio for the first time has
 * the counter running already, so the Studio loads itself afresh once
 * (components/studio/StudioClient.tsx). The server no longer hints at
 * the script ahead of time, so it starts a moment later than it used
 * to for a first-time visitor.
 */
export function PageViewCounter() {
  const counted = useSyncExternalStore(nothingToWatch, countsPageViews, notKnownYet)
  if (!counted) return null
  return (
    <Script
      src={COUNTER_SRC}
      strategy="afterInteractive"
      type="module"
      data-cf-beacon={COUNTER_SETTINGS}
    />
  )
}
