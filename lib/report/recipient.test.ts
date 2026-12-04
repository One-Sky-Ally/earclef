import { test } from 'node:test'
import assert from 'node:assert/strict'
import { reportRecipient } from './recipient'

test('the recipient comes from the private setting, tidied', () => {
  assert.equal(reportRecipient('owner@example.org'), 'owner@example.org')
  assert.equal(reportRecipient('  Owner@Example.org  '), 'owner@example.org')
})

test('no setting, or one that is not an address, means no recipient', () => {
  assert.equal(reportRecipient(undefined), null)
  assert.equal(reportRecipient(''), null)
  assert.equal(reportRecipient('   '), null)
  assert.equal(reportRecipient('not-an-address'), null)
  assert.equal(reportRecipient('a@example.org, b@example.org'), null)
  assert.equal(reportRecipient('owner@example.org\r\nBcc: other@example.org'), null)
})
