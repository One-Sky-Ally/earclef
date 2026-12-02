/**
 * The research scripts' User-Agent: the contact comes from EARCLEF_CONTACT
 * (environment, then .env.local) and is never committed; without it the
 * agent names the client and the site only.
 *   node --test scripts/test/user-agent.test.mjs
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { contactFrom, userAgent } from '../lib/userAgent.mjs'

const CONTACT = 'someone@example.org'

function withEnvFile(text, run) {
  const dir = mkdtempSync(join(tmpdir(), 'earclef-ua-'))
  const envPath = join(dir, '.env.local')
  try {
    if (text !== null) writeFileSync(envPath, text)
    return run(envPath)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

test('no contact anywhere: the client and the site, no address', () => {
  withEnvFile(null, (envPath) => {
    assert.equal(
      userAgent('EarClefStories/0.1', { env: {}, envPath }),
      'EarClefStories/0.1 (https://earclef.com)',
    )
  })
})

test('the environment wins over .env.local', () => {
  withEnvFile('EARCLEF_CONTACT=file@example.org\n', (envPath) => {
    assert.equal(
      userAgent('EarClefExplore/0.1', { env: { EARCLEF_CONTACT: CONTACT }, envPath }),
      `EarClefExplore/0.1 (https://earclef.com; ${CONTACT})`,
    )
  })
})

test('.env.local is read when the environment has no contact', () => {
  withEnvFile(`OWNER_KEY=abc\nEARCLEF_CONTACT=${CONTACT}\nOTHER=x\n`, (envPath) => {
    assert.equal(
      userAgent('EarClefHitsPlay/0.1', { env: {}, envPath }),
      `EarClefHitsPlay/0.1 (https://earclef.com; ${CONTACT})`,
    )
  })
})

test('quotes, spaces and CRLF around the value are dropped; an empty value is no contact', () => {
  assert.equal(contactFrom({}, `EARCLEF_CONTACT="${CONTACT}"\r\n`), CONTACT)
  assert.equal(contactFrom({}, `EARCLEF_CONTACT='${CONTACT}'\n`), CONTACT)
  assert.equal(contactFrom({ EARCLEF_CONTACT: `  ${CONTACT} ` }, null), CONTACT)
  assert.equal(contactFrom({}, 'EARCLEF_CONTACT=\n'), null)
  assert.equal(contactFrom({ EARCLEF_CONTACT: '   ' }, null), null)
})

test('a value a header cannot carry (line breaks, non-ASCII) is no contact, so fetches keep working', () => {
  assert.equal(contactFrom({ EARCLEF_CONTACT: `${CONTACT}\r\nX-Injected: 1` }, null), null)
  assert.equal(contactFrom({}, 'EARCLEF_CONTACT=名前@example.org\n'), null)
  withEnvFile('EARCLEF_CONTACT=\u0007bell@example.org\n', (envPath) => {
    assert.equal(userAgent('EarClefStories/0.1', { env: {}, envPath }), 'EarClefStories/0.1 (https://earclef.com)')
  })
})

test('a commented-out or differently named key is not the contact', () => {
  assert.equal(contactFrom({}, `# EARCLEF_CONTACT=${CONTACT}\nMY_EARCLEF_CONTACT=${CONTACT}\n`), null)
})
