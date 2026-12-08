import { afterEach, beforeEach, test } from 'node:test'
import assert from 'node:assert/strict'
import { countEvent, countPlay } from './beacon'

const OWNER_STORAGE_KEY = 'earclef-owner-key'
const PASSCODE = 'a made-up passcode'

interface Sent {
  url: string
  init: RequestInit
}

type Globals = { window?: unknown; fetch: typeof fetch }

const realFetch = globalThis.fetch
const realNavigator = Object.getOwnPropertyDescriptor(globalThis, 'navigator')

let sent: Sent[] = []
let stored: Record<string, string> = {}

function setNavigator(value: object): void {
  Object.defineProperty(globalThis, 'navigator', { value, configurable: true, writable: true })
}

/** Stands in for a browser on this page of the site. */
function openBrowser(pathname: string): void {
  ;(globalThis as Globals).window = {
    location: { pathname },
    localStorage: { getItem: (key: string) => stored[key] ?? null },
  }
}

beforeEach(() => {
  sent = []
  stored = {}
  setNavigator({})
  ;(globalThis as Globals).fetch = (async (url: string, init: RequestInit) => {
    sent.push({ url, init })
    return new Response(null, { status: 204 })
  }) as typeof fetch
  openBrowser('/feed')
})

afterEach(() => {
  delete (globalThis as Globals).window
  ;(globalThis as Globals).fetch = realFetch
  if (realNavigator) Object.defineProperty(globalThis, 'navigator', realNavigator)
})

test("a visitor's play is counted as what happened and where, and nothing else", () => {
  countEvent('play')
  assert.equal(sent.length, 1)
  const [{ url, init }] = sent
  assert.equal(url, '/api/tally')
  assert.equal(init.method, 'POST')
  assert.equal(init.credentials, 'omit')
  assert.deepEqual(JSON.parse(String(init.body)), { k: 'play', s: 'feed' })
})

test("the owner's own plays, saves and shares are not counted", () => {
  stored = { [OWNER_STORAGE_KEY]: PASSCODE }
  countEvent('play')
  countEvent('save')
  countEvent('share')
  countPlay('a-song-the-owner-played')
  assert.deepEqual(sent, [])
})

test('a browser that no longer holds the passcode is counted again', () => {
  stored = { [OWNER_STORAGE_KEY]: PASSCODE }
  countEvent('save')
  assert.equal(sent.length, 0)
  stored = {}
  countEvent('save')
  assert.equal(sent.length, 1)
  assert.deepEqual(JSON.parse(String(sent[0].init.body)), { k: 'save', s: 'feed' })
})

test('a count carries only what happened and where, whatever else the browser holds', () => {
  stored = { 'some-other-entry': PASSCODE }
  countEvent('share')
  assert.equal(sent.length, 1)
  assert.equal(JSON.stringify(sent).includes(PASSCODE), false)
  assert.deepEqual(Object.keys(JSON.parse(String(sent[0].init.body))).sort(), ['k', 's'])
  assert.deepEqual(sent[0].init.headers, { 'Content-Type': 'application/json' })
})

test('a song is one play however often it is paused and resumed', () => {
  countPlay('one-song')
  countPlay('one-song')
  countPlay('another-song')
  assert.equal(sent.length, 2)
})

test('a browser that asks not to be tracked is not counted', () => {
  setNavigator({ globalPrivacyControl: true })
  countEvent('play')
  setNavigator({ doNotTrack: '1' })
  countEvent('play')
  assert.deepEqual(sent, [])
})

test('counting never throws, even when the request cannot be made', () => {
  ;(globalThis as Globals).fetch = (() => {
    throw new Error('offline')
  }) as unknown as typeof fetch
  assert.doesNotThrow(() => countEvent('play'))
})

test('on the server nothing is counted', () => {
  delete (globalThis as Globals).window
  countEvent('play')
  assert.deepEqual(sent, [])
})
