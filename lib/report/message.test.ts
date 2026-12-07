import { test } from 'node:test'
import assert from 'node:assert/strict'
import { renderReport } from './layout'
import { renderMessage } from './message'
import { sampleReport } from './visualFixture'

test('the message is the plain summary, untouched, with the visual version beside it', () => {
  const report = sampleReport()
  const plain = renderReport(report)
  const message = renderMessage(report)
  assert.equal(message.subject, plain.subject)
  assert.equal(message.text, plain.text)
  assert.ok(message.html?.startsWith('<!doctype html>'))
  assert.ok(message.html?.includes('<pre'))
})

test('if the visual version cannot be drawn, the plain summary still goes out', (t) => {
  const complaints = t.mock.method(console, 'error', () => {})
  const report = sampleReport()
  const message = renderMessage(report, () => {
    throw new Error('the drawing failed')
  })
  assert.equal(message.html, undefined)
  assert.equal(message.text, renderReport(report).text)
  assert.equal(message.subject, renderReport(report).subject)
  assert.equal(complaints.mock.callCount(), 1)
})
