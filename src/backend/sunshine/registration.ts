import type { Runner } from 'common/types'
import { supportsSunshineRunner, type SunshineRequest, type SunshineResult } from 'common/types/sunshine'
import { rememberedConnectionProfile } from './credentials'
import { gameKey } from './model'

// Only non-secret, last-confirmed registration state is kept for this Heroic session.
const confirmed = new Map<string, boolean>()

/** Updates the session status only after Sunshine confirms a successful operation. */
export function recordRegistration(appName: string, runner: Runner, result: SunshineResult): void {
  if (result.success) confirmed.set(gameKey(runner, appName), result.exported)
}

/**
 * Refreshes registration using an explicitly remembered connection, if available.
 * Otherwise returns the last confirmed state for this game, or undefined if unknown.
 */
export async function readRegistration(
  appName: string,
  runner: Runner,
  check: (request: SunshineRequest) => Promise<SunshineResult>
): Promise<boolean | undefined> {
  if (process.platform !== 'linux' || !supportsSunshineRunner(runner)) return undefined
  try {
    const profile = await rememberedConnectionProfile()
    if (profile) {
      const result = await check({
        action: 'check', appName, runner,
        connection: { ...profile, password: '' }
      })
      recordRegistration(appName, runner, result)
    }
  } catch {
    // When the keyring or Sunshine is unavailable, the last confirmed state
    // remains useful; failure is not evidence that the game was removed.
  }
  return confirmed.get(gameKey(runner, appName))
}
