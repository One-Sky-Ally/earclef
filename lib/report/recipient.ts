/**
 * Who the weekly summary goes to. The address lives only in a private
 * setting on the host (never in this repository, which is public); with
 * no setting, or one that is not a single address, nothing is sent.
 */
import { EMAIL_PATTERN, normalizeEmail } from '../membership/types'

export const RECIPIENT_SETTING = 'WEEKLY_REPORT_TO'

export function reportRecipient(
  setting: string | undefined = process.env[RECIPIENT_SETTING],
): string | null {
  const address = normalizeEmail(setting ?? '')
  return EMAIL_PATTERN.test(address) ? address : null
}
