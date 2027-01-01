import { app } from 'electron'
import { access } from 'node:fs/promises'
import { constants } from 'node:fs'
import { delimiter, isAbsolute, join } from 'node:path'
import { appFolder } from 'backend/constants/paths'
import { isAppImage, isFlatpak } from 'backend/constants/environment'
import { getGame } from 'backend/utils'
import { attachOverrides } from 'backend/game_overrides'
import { supportsSunshineRunner, type SunshineRequest, type SunshineResult } from 'common/types/sunshine'
import { applicationPayload, canRefreshCover, gameKey, legacyLauncherCommand, ownedIndex, sunshineLaunchArguments, sunshineLaunchCommand } from './model'
import { SunshineClient } from './client'
import { rememberConnection, rememberSessionConnection, resolveConnection } from './credentials'
import { recordRegistration } from './registration'
import { makeCover } from './artwork'

async function heroicCommand(): Promise<string[]> {
  if (isFlatpak) return ['flatpak', 'run', 'com.heroicgameslauncher.hgl']
  if (isAppImage && process.env.APPIMAGE) return [process.env.APPIMAGE]
  const executable = app.getPath('exe')
  if (app.isPackaged && executable.toLowerCase().endsWith('/heroic')) return [executable]
  for (const directory of (process.env.PATH || '').split(delimiter)) {
    if (!isAbsolute(directory)) continue
    const wrapper = join(directory, 'heroic')
    try {
      await access(wrapper, constants.X_OK)
      return [wrapper]
    } catch {
      // Continue looking for the distribution's launcher.
    }
  }
  throw new Error('Cannot find an installed Heroic executable. Use the RPM or AppImage build.')
}

async function manage(request: SunshineRequest): Promise<SunshineResult> {
  try {
    if (process.platform !== 'linux' || !supportsSunshineRunner(request.runner)) {
      throw new Error('Sunshine game export is supported for installed Epic, GOG, Amazon and sideload games on Linux.')
    }
    if (!['check', 'add', 'remove'].includes(request.action)) throw new Error('Invalid Sunshine operation.')
    const game = getGame(request.appName, request.runner).getGameInfo()
    if (request.action === 'add' && (!game.is_installed || game.install.is_dlc)) {
      throw new Error('Install the base game before adding it to Sunshine.')
    }
    const key = gameKey(request.runner, request.appName)
    const launcher = join(appFolder, 'sunshine', 'launch', key + '.sh')
    const launchArguments = sunshineLaunchArguments(request.runner, request.appName)
    const legacy = legacyLauncherCommand(launcher)
    const client = await SunshineClient.connect(await resolveConnection(request.connection))
    const initialApps = await client.list()
    const existing = ownedIndex(initialApps, launchArguments, legacy)
    if (request.action === 'check') {
      return { success: true, exported: existing >= 0, message: existing >= 0 ? 'This game is already in Sunshine.' : 'Connected to Sunshine. This game has not been exported.' }
    }
    if (request.action === 'remove') {
      if (existing >= 0) {
        // Re-read immediately before an index-based mutation.
        const current = ownedIndex(await client.list(), launchArguments, legacy)
        if (current >= 0) await client.remove(current)
      }
      const stillExported = ownedIndex(await client.list(), launchArguments, legacy) >= 0
      if (stillExported) throw new Error('Sunshine did not remove the application.')
      return { success: true, exported: false, message: 'Game removed from Sunshine. Your installed game is unchanged.' }
    }
    const command = sunshineLaunchCommand(await heroicCommand(), request.runner, request.appName)
    const coverPath = join(appFolder, 'sunshine', 'covers', key + '.png')
    const cover = canRefreshCover(initialApps[existing], coverPath)
      ? await makeCover(attachOverrides(game), coverPath)
      : undefined
    // Re-read after image processing before performing an index-based mutation.
    const apps = await client.list()
    const current = ownedIndex(apps, launchArguments, legacy)
    if (current >= 0) {
      const entry = apps[current]
      const refreshArtwork = canRefreshCover(entry, coverPath)
      const imagePath = refreshArtwork && cover ? cover : entry['image-path']
      if (entry.cmd !== command || (refreshArtwork && cover)) {
        await client.update(current, { ...entry, cmd: command, 'image-path': imagePath })
        const saved = (await client.list()).find((app) => app.cmd === command)
        if (!saved || (imagePath && saved['image-path'] !== imagePath)) {
          throw new Error('Sunshine did not save the updated application.')
        }
      }
      const artworkMessage = !refreshArtwork
        ? 'Custom Sunshine artwork preserved.'
        : cover ? 'Artwork refreshed.' : 'No usable new artwork was available; existing artwork preserved.'
      return { success: true, exported: true, message: 'Already in Sunshine. Launcher refreshed. ' + artworkMessage }
    }
    await client.add(applicationPayload(game.title, command, cover))
    if (ownedIndex(await client.list(), launchArguments, legacy) < 0) throw new Error('Sunshine did not save the application.')
    return { success: true, exported: true, message: cover ? 'Added to Sunshine with artwork.' : 'Added to Sunshine. No usable artwork was available.' }
  } catch (error) {
    return { success: false, message: error instanceof Error ? error.message : 'Sunshine export failed.' }
  }
}

// Serialize all mutations from this Heroic instance so positional indexes
// aren't invalidated by other concurrent Heroic exports.
let queue: Promise<unknown> = Promise.resolve()
export function manageSunshine(request: SunshineRequest): Promise<SunshineResult> {
  const result = queue.then(async () => {
    const outcome = await manage(request)
    recordRegistration(request.appName, request.runner, outcome)
    if (!outcome.success || !request.connection.password) return outcome
    const scope = request.rememberPassword
    if (scope !== 'session' && scope !== 'permanent') return outcome
    try {
      if (scope === 'permanent') {
        await rememberConnection(request.connection)
        return { ...outcome, message: outcome.message + ' Password remembered securely.' }
      }
      rememberSessionConnection(request.connection)
      return { ...outcome, message: outcome.message + ' Password remembered for this Heroic session.' }
    } catch {
      return { ...outcome, message: outcome.message + ' Password was not remembered. If permanent storage is unavailable, choose Remember for this session.' }
    }
  })
  queue = result.catch(() => undefined)
  return result
}
