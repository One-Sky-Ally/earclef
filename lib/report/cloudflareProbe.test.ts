import { test } from 'node:test'
import assert from 'node:assert/strict'
import { isTypeName, probeCloudflareType } from './cloudflareProbe'

const ENV = {
  CLOUDFLARE_API_TOKEN: 'test-token-not-a-real-one',
  CLOUDFLARE_ACCOUNT_ID: '0123456789abcdef0123456789abcdef',
}

test('only a plain type name can be looked up', () => {
  assert.ok(isTypeName('AccountRumPageloadEventsAdaptiveGroups'))
  assert.ok(isTypeName('Account_Filter_InputObject'))
  assert.ok(!isTypeName('Account") { name } evil: __type(name: "X'))
  assert.ok(!isTypeName(''))
  assert.ok(!isTypeName('a'.repeat(200)))
  assert.ok(!isTypeName(7))
})

test('a lookup asks about that one type and returns what Cloudflare says', async () => {
  let asked = ''
  const fetcher = (async (_url: unknown, init?: RequestInit) => {
    asked = String(JSON.parse(String(init?.body)).query)
    return new Response(JSON.stringify({ data: { __type: { name: 'Thing', fields: [] } } }))
  }) as typeof fetch
  const result = await probeCloudflareType('Thing', ENV, fetcher)
  assert.ok(asked.includes('__type(name: "Thing")'))
  assert.deepEqual(result, {
    status: 'ok',
    body: { data: { __type: { name: 'Thing', fields: [] } } },
  })
})

test('no key, a bad name or silence are each said plainly', async () => {
  const never = (async () => {
    throw new Error('offline')
  }) as typeof fetch
  assert.deepEqual(await probeCloudflareType('Thing', {}, never), { status: 'not-configured' })
  assert.deepEqual(await probeCloudflareType('no spaces', ENV, never), { status: 'bad-name' })
  assert.deepEqual(await probeCloudflareType('Thing', ENV, never), { status: 'no-answer' })
})
