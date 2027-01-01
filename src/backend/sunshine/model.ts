import { createHash } from 'node:crypto'
import type { Runner } from 'common/types'

export interface SunshineApp {
  name?: string
  cmd?: string
}

export function gameKey(runner: Runner, appName: string): string {
  return createHash('sha256')
    .update(JSON.stringify([runner, appName]))
    .digest('hex')
}

export function shellQuote(value: string): string {
  return "'" + value.replaceAll("'", "'\\''") + "'"
}

export function launchScript(
  command: string[],
  runner: Runner,
  appName: string
): string {
  if (!command.length || command.some((part) => part.includes('\0'))) {
    throw new Error('Heroic executable is not available.')
  }
  const query = new URLSearchParams({ appName, runner })
  return '#!/bin/sh\nexec ' +
    [...command, '--no-gui', 'heroic://launch?' + query].map(shellQuote).join(' ') +
    '\n'
}

export function ownedIndex(apps: SunshineApp[], command: string): number {
  const matches = apps.flatMap((entry, index) =>
    entry.cmd === command ? [index] : []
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
