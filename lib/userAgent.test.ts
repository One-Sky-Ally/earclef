/**
 *   node --import ./scripts/test/resolve-ts.mjs --test lib/userAgent.test.ts
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { userAgent } from './userAgent.ts'

const CONTACT = 'someone@example.org'

test('no contact configured: the client and the site, no address', () => {
  assert.equal(userAgent('EarClefExplore/0.1', undefined), 'EarClefExplore/0.1 (https://earclef.com)')
  assert.equal(userAgent('EarClefFeed/0.1', '   '), 'EarClefFeed/0.1 (https://earclef.com)')
})

test('a configured contact follows the site, trimmed', () => {
  assert.equal(
    userAgent('EarClefDiscover/0.1', ` ${CONTACT} `),
    `EarClefDiscover/0.1 (https://earclef.com; ${CONTACT})`,
  )
})

test('a value a header cannot carry (line breaks, non-ASCII) is no contact, so fetches keep working', () => {
  assert.equal(userAgent('EarClefExplore/0.1', `${CONTACT}\r\nX-Injected: 1`), 'EarClefExplore/0.1 (https://earclef.com)')
  assert.equal(userAgent('EarClefExplore/0.1', '名前@example.org'), 'EarClefExplore/0.1 (https://earclef.com)')
})

test('the contact defaults to EARCLEF_CONTACT from the environment', () => {
  const saved = process.env.EARCLEF_CONTACT
  try {
    process.env.EARCLEF_CONTACT = CONTACT
    assert.equal(userAgent('EarClefExplore/0.1'), `EarClefExplore/0.1 (https://earclef.com; ${CONTACT})`)
    delete process.env.EARCLEF_CONTACT
    assert.equal(userAgent('EarClefExplore/0.1'), 'EarClefExplore/0.1 (https://earclef.com)')
  } finally {
    if (saved === undefined) delete process.env.EARCLEF_CONTACT
    else process.env.EARCLEF_CONTACT = saved
  }
})
