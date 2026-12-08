import { afterEach, test } from 'node:test'
import assert from 'node:assert/strict'
import { isOwnerBrowser } from './ownerClient'

const STORAGE_KEY = 'earclef-owner-key'

type Globals = { window?: unknown }

/** Stands in for a browser whose storage holds these entries. */
function openBrowser(entries: Record<string, string>): void {
  ;(globalThis as Globals).window = {
    localStorage: { getItem: (key: string) => entries[key] ?? null },
  }
}

afterEach(() => {
  delete (globalThis as Globals).window
})

test('on the server there is no browser, so it is nobody in particular', () => {
  assert.equal(isOwnerBrowser(), false)
})

test('a browser that never unlocked the Studio is a visitor', () => {
  openBrowser({})
  assert.equal(isOwnerBrowser(), false)
})

test('a browser that holds the Studio passcode is the owner', () => {
  openBrowser({ [STORAGE_KEY]: 'a made-up passcode' })
  assert.equal(isOwnerBrowser(), true)
})

test('an empty entry is not a passcode', () => {
  openBrowser({ [STORAGE_KEY]: '' })
  assert.equal(isOwnerBrowser(), false)
})

test('other things the site keeps in the browser do not make it the owner', () => {
  openBrowser({ 'earclef-likes': '[]', 'earclef-owner': 'yes' })
  assert.equal(isOwnerBrowser(), false)
})

test('a browser that will not let its storage be read is a visitor', () => {
  ;(globalThis as Globals).window = {
    localStorage: {
      getItem: () => {
        throw new Error('storage is blocked')
      },
    },
  }
  assert.equal(isOwnerBrowser(), false)
})
