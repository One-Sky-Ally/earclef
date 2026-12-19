#!/usr/bin/env node
/**
 * Writes the weekly email's visual version (lib/report/visual.ts) for a
 * few made-up weeks, so a change to it can be looked at in a browser
 * before it ships. Nothing is sent and nothing real is read.
 *
 *   node --import ./scripts/test/resolve-ts.mjs scripts/preview-weekly-email.mjs [folder]
 *
 * Without a folder the pages go to .email-preview/ in the project, which
 * git ignores and the app's Browser pane can open. Pages already there
 * from an earlier run are written over.
 */
import { mkdir, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { renderMessage } from '../lib/report/message'
import {
  busyReport,
  downReport,
  junkReport,
  quietReport,
  sampleReport,
} from '../lib/report/visualFixture'

const WEEKS = {
  ordinary: sampleReport,
  busy: busyReport,
  'junk-sites': junkReport,
  quiet: quietReport,
  'nothing-read': downReport,
}

const DEFAULT_FOLDER = '.email-preview'

const target = resolve(process.argv[2] ?? DEFAULT_FOLDER)
await mkdir(target, { recursive: true })
for (const [name, build] of Object.entries(WEEKS)) {
  const { html } = renderMessage(build())
  if (!html) throw new Error(`The visual version for the "${name}" week could not be drawn`)
  const file = join(target, `${name}.html`)
  await writeFile(file, html)
  console.info(file)
}
