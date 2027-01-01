import { createHash } from 'node:crypto'
import type { Runner } from 'common/types'

export interface SunshineApp {
  name?: string
  cmd?: string
  'image-path'?: string
}

/** Only replace missing artwork or the cover managed by this integration. */
export function canRefreshCover(entry: SunshineApp | undefined, managedPath: string): boolean {
  return !entry?.['image-path'] || entry['image-path'] === managedPath
}

export function gameKey(runner: Runner, appName: string): string {
  return createHash('sha256')
    .update(JSON.stringify([runner, appName]))
    .digest('hex')
}

/** Matches launcher entries generated before direct commands were supported. */
export function legacyLauncherCommand(path: string): string {
  return "'" + path.replaceAll("'", "'\\''") + "'"
}

function sunshineArgument(value: string): string {
  if (/["\\\r\n\0]/.test(value)) {
    throw new Error('Heroic executable path contains characters unsupported by Sunshine launch commands.')
  }
  return '"' + value + '"'
}

/** Generates the Heroic protocol arguments; the source marker identifies our own exports. */
export function sunshineLaunchArguments(runner: Runner, appName: string): string {
  const query = new URLSearchParams({ appName, runner, gui: 'false', source: 'heroic-sunshine' })
  return '--no-gui ' + sunshineArgument('heroic://launch?' + query)
}

/** Sunshine parses a command line rather than evaluating a POSIX shell expression. */
export function sunshineLaunchCommand(command: string[], runner: Runner, appName: string): string {
  if (!command.length) throw new Error('Heroic executable is not available.')
  return command.map(sunshineArgument).join(' ') + ' ' + sunshineLaunchArguments(runner, appName)
}

/** Recognizes only explicitly marked commands or this game's legacy wrapper. */
export function ownedIndex(apps: SunshineApp[], launchArguments: string, legacyCommand: string): number {
  const matches = apps.flatMap((entry, index) =>
    entry.cmd && (entry.cmd === legacyCommand || entry.cmd.endsWith(' ' + launchArguments)) ? [index] : []
  )
  if (matches.length > 1) {
    throw new Error('Sunshine contains duplicate managed entries. Resolve them in Sunshine before continuing.')
  }
  return matches[0] ?? -1
}

export function applicationPayload(name: string, command: string, imagePath?: string) {
  return {
    name,
    index: -1,
    cmd: command,
    output: '',
    elevated: false,
    'auto-detach': true,
    'wait-all': true,
    'exit-timeout': 5,
    'exclude-global-prep-cmd': false,
    'prep-cmd': [],
    detached: [],
    'image-path': imagePath ?? ''
  }
}
