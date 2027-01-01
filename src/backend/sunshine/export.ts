import { app, nativeImage } from 'electron'
import { access, mkdir, readFile, stat, writeFile } from 'node:fs/promises'
import { constants } from 'node:fs'
import { delimiter, dirname, isAbsolute, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { appFolder } from 'backend/constants/paths'
import { isAppImage, isFlatpak } from 'backend/constants/environment'
import { getGame } from 'backend/utils'
import type { GameInfo } from 'common/types'
import { supportsSunshineRunner, type SunshineRequest, type SunshineResult } from 'common/types/sunshine'
import { applicationPayload, gameKey, legacyLauncherCommand, ownedIndex, sunshineLaunchArguments, sunshineLaunchCommand } from './model'
import { SunshineClient } from './client'
import { rememberConnection, rememberSessionConnection, resolveConnection } from './credentials'
import { recordRegistration } from './registration'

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

async function makeCover(game: GameInfo, path: string): Promise<string | undefined> {
  // Artwork is best effort; a missing image must not prevent game export.
  for (const source of [game.art_cover, game.art_square]) {
    if (!source) continue
    try {
      const url = new URL(source.replace('{ext}', 'jpg'))
      let bytes: Buffer
      const max = 10 * 1024 * 1024
      if (url.protocol === 'file:') {
        const file = fileURLToPath(url)
        if ((await stat(file)).size > max) continue
        bytes = await readFile(file)
      } else if (url.protocol === 'https:') {
        const response = await fetch(url, { signal: AbortSignal.timeout(6000), redirect: 'error' })
        if (!response.ok || !response.body) continue
        const chunks: Uint8Array[] = []
        const reader = response.body.getReader()
        let size = 0
        let tooLarge = false
        try {
          while (true) {
            const { done, value } = await reader.read()
            if (done) break
            size += value.byteLength
            if (size > max) { tooLarge = true; break }
            chunks.push(value)
          }
        } finally {
          await reader.cancel().catch(() => undefined)
        }
        if (tooLarge) continue
        bytes = Buffer.concat(chunks)
      } else {
        continue
      }
      const image = nativeImage.createFromBuffer(bytes)
      if (image.isEmpty()) continue
      const { width, height } = image.getSize()
      if (width > 16384 || height > 16384) continue
      const resized = height >= width
        ? image.resize({ height: Math.min(height, 960) })
        : image.resize({ width: Math.min(width, 960) })
      await mkdir(dirname(path), { recursive: true, mode: 0o700 })
      await writeFile(path, resized.toPNG(), { mode: 0o600 })
      return path
    } catch {
      // Try the next existing artwork source.
    }
  }
  return undefined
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
    const existing = ownedIndex(await client.list(), launchArguments, legacy)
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
    if (existing >= 0) {
      const apps = await client.list()
      const current = ownedIndex(apps, launchArguments, legacy)
      if (current >= 0) {
        if (apps[current].cmd !== command) {
          // Migrate only the launch command; retain the user's other app settings.
          await client.update(current, { ...apps[current], cmd: command })
          if (!(await client.list()).some((app) => app.cmd === command)) throw new Error('Sunshine did not update the launcher command.')
        }
        return { success: true, exported: true, message: 'Already in Sunshine. Launcher refreshed; existing Sunshine settings preserved.' }
      }
    }
    const cover = await makeCover(game, join(appFolder, 'sunshine', 'covers', key + '.png'))
    // An entry may have appeared while artwork was fetched. Do not duplicate it.
    if (ownedIndex(await client.list(), launchArguments, legacy) < 0) {
      await client.add(applicationPayload(game.title, command, cover))
    }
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
