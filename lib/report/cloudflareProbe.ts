/**
 * A troubleshooting aid for the Cloudflare reader (./cloudflare.ts):
 * asks Cloudflare's GraphQL API to describe one of its own types — the
 * fields, filters and orderings it accepts — so a field Cloudflare has
 * renamed can be found and fixed without guessing. It reads the API's
 * description of itself, never any site data. Owner-only, through
 * /api/studio/weekly-report?probe=<TypeName>.
 */
import { askCloudflare, cloudflareKeys, type CloudflareEnv } from './cloudflare'

const TYPE_NAME_SHAPE = /^[A-Za-z_][A-Za-z0-9_]{0,99}$/

const TYPE_REF = 'name kind ofType { name kind ofType { name kind } }'

export type ProbeResult =
  | { status: 'ok'; body: unknown }
  | { status: 'not-configured' }
  | { status: 'bad-name' }
  | { status: 'no-answer' }

export function isTypeName(value: unknown): value is string {
  return typeof value === 'string' && TYPE_NAME_SHAPE.test(value)
}

export async function probeCloudflareType(
  typeName: string,
  env: CloudflareEnv = process.env,
  fetcher: typeof fetch = fetch,
): Promise<ProbeResult> {
  const keys = cloudflareKeys(env)
  if (!keys) return { status: 'not-configured' }
  if (!isTypeName(typeName)) return { status: 'bad-name' }
  const query = `{
  __type(name: "${typeName}") {
    name
    kind
    fields { name type { ${TYPE_REF} } }
    inputFields { name type { ${TYPE_REF} } }
    enumValues { name }
  }
}`
  const body = await askCloudflare(query, keys.token, fetcher)
  return body === null ? { status: 'no-answer' } : { status: 'ok', body }
}
