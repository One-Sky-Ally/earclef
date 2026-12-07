/**
 * The weekly summary as it is emailed: the plain text
 * (lib/report/layout.ts), which never changes shape, and beside it the
 * visual version (lib/report/visual.ts). The plain text is the email;
 * the visual version is an extra. If it cannot be drawn for any reason
 * the summary goes out as plain text alone rather than not at all.
 */
import { renderReport } from './layout'
import type { WeeklyReport } from './summary'
import { renderVisual } from './visual'

export interface ReportMessage {
  subject: string
  text: string
  /** Absent when the visual version could not be drawn. */
  html?: string
}

export function renderMessage(
  report: WeeklyReport,
  draw: (report: WeeklyReport, text: string) => string = renderVisual,
): ReportMessage {
  const plain = renderReport(report)
  try {
    return { ...plain, html: draw(report, plain.text) }
  } catch (error) {
    console.error('weekly-report: the visual version could not be drawn; sending plain text only', error)
    return plain
  }
}
