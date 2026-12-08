import { afterEach, test } from 'node:test'
import assert from 'node:assert/strict'
import {
  COUNTER_SRC,
  countsPageViews,
  pageCounterRunning,
  stillCountedAfterUnlock,
} from './pageCounter'

const OWNER_STORAGE_KEY = 'earclef-owner-key'

type Globals = { document?: unknown; window?: unknown }

/** Stands in for a browser that holds, or does not hold, the Studio passcode. */
function openBrowser(holdsPasscode: boolean): void {
  ;(globalThis as Globals).window = {
    localStorage: {
      getItem: (key: string) =>
        holdsPasscode && key === OWNER_STORAGE_KEY ? 'a made-up passcode' : null,
    },
  }
}

/** Stands in for an open page that holds these scripts. */
function openPage(scriptSources: string[]): string[] {
  const asked: string[] = []
  ;(globalThis as Globals).document = {
    querySelector: (selector: string) => {
      asked.push(selector)
      return scriptSources.some((src) => selector === `script[src="${src}"]`) ? {} : null
    },
  }
  return asked
}

afterEach(() => {
  delete (globalThis as Globals).document
  delete (globalThis as Globals).window
})

test('on the server there is no page, so no counter is running', () => {
  assert.equal(pageCounterRunning(), false)
})

test('a page that never loaded the counter is not being counted', () => {
  openPage(['https://example.com/another-script.js'])
  assert.equal(pageCounterRunning(), false)
})

test("a page that loaded Cloudflare's counter is being counted", () => {
  const asked = openPage([COUNTER_SRC])
  assert.equal(pageCounterRunning(), true)
  assert.deepEqual(asked, [`script[src="${COUNTER_SRC}"]`])
})

test('the counter is the one Cloudflare serves', () => {
  assert.equal(COUNTER_SRC, 'https://static.cloudflareinsights.com/beacon.min.js')
})

test('a page that cannot be asked counts as not counted, without an error', () => {
  ;(globalThis as Globals).document = {
    querySelector: () => {
      throw new Error('no page to ask')
    },
  }
  assert.equal(pageCounterRunning(), false)
})

test("a visitor's page views are counted, the owner's are not", () => {
  openBrowser(false)
  assert.equal(countsPageViews(), true)
  openBrowser(true)
  assert.equal(countsPageViews(), false)
})

test('a browser that has just typed the passcode, with the counter running, needs a fresh load', () => {
  openBrowser(true)
  openPage([COUNTER_SRC])
  assert.equal(stillCountedAfterUnlock(true), true)
})

test('a browser that opened the Studio with a passcode it already held is never sent round again', () => {
  // Even if something else put the counter on the page: no second load, so no loop.
  openBrowser(true)
  openPage([COUNTER_SRC])
  assert.equal(stillCountedAfterUnlock(false), false)
})

test('with no counter running there is nothing to stop', () => {
  openBrowser(true)
  openPage([])
  assert.equal(stillCountedAfterUnlock(true), false)
})

test('a browser that could not keep the passcode is left as it is', () => {
  // A fresh load would lock it out of the Studio again and change nothing.
  openBrowser(false)
  openPage([COUNTER_SRC])
  assert.equal(stillCountedAfterUnlock(true), false)
})
