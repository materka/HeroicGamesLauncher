import { createHash, randomUUID } from 'node:crypto'
import { mkdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { appFolder } from 'backend/constants/paths'
import { getMainWindow } from 'backend/main_window'
import type { GameInfo } from 'common/types'

const maxBytes = 10 * 1024 * 1024

/** Prefer the user's artwork, then the image used by Heroic's vertical library cards. */
export function coverSources(game: Pick<GameInfo, 'art_square' | 'art_cover' | 'overrides'>): string[] {
  return [...new Set([
    game.overrides?.art_square, game.overrides?.art_cover,
    game.art_square, game.art_cover
  ].filter((source): source is string => Boolean(source)).map((source) => source.replace('{ext}', 'jpg')))]
}

/** Center an image within the target rectangle, without cropping or stretching. */
export function fitCover(width: number, height: number, targetWidth: number, targetHeight: number) {
  const scale = Math.min(targetWidth / width, targetHeight / height)
  const w = Math.max(1, Math.round(width * scale))
  const h = Math.max(1, Math.round(height * scale))
  return { x: (targetWidth - w) / 2, y: (targetHeight - h) / 2, width: w, height: h }
}

async function readImageFile(path: string): Promise<Buffer> {
  const info = await stat(path)
  if (!info.isFile() || info.size > maxBytes) throw new Error('Invalid artwork file.')
  const bytes = await readFile(path)
  if (bytes.length > maxBytes) throw new Error('Artwork exceeds size limit.')
  return bytes
}

async function downloadImage(url: URL): Promise<Buffer> {
  const signal = AbortSignal.timeout(6000)
  for (let redirects = 0; redirects <= 4; redirects++) {
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) {
      throw new Error('Unsupported artwork URL.')
    }
    const response = await fetch(url, { signal, redirect: 'manual', credentials: 'omit' })
    if ([301, 302, 303, 307, 308].includes(response.status)) {
      await response.body?.cancel()
      const location = response.headers.get('location')
      if (!location) throw new Error('Invalid artwork redirect.')
      const next = new URL(location, url)
      if (url.protocol === 'https:' && next.protocol !== 'https:') throw new Error('Insecure artwork redirect.')
      url = next
      continue
    }
    if (!response.ok || !response.body) {
      await response.body?.cancel()
      throw new Error('Artwork download failed.')
    }
    const reader = response.body.getReader()
    const chunks: Uint8Array[] = []
    let size = 0
    try {
      while (true) {
        const { done, value } = await reader.read()
        if (done) break
        size += value.byteLength
        if (size > maxBytes) throw new Error('Artwork exceeds size limit.')
        chunks.push(value)
      }
    } finally {
      await reader.cancel().catch(() => undefined)
    }
    return Buffer.concat(chunks)
  }
  throw new Error('Too many artwork redirects.')
}

// Runs in Chromium, not the Node main process. Keep this function self-contained
// (including its injected geometry function) so it can also decode WebP/AVIF.
async function renderCover(base64: string, fit: typeof fitCover): Promise<string> {
  const decoded = atob(base64)
  const bytes = new Uint8Array(decoded.length)
  for (let i = 0; i < decoded.length; i++) bytes[i] = decoded.charCodeAt(i)
  const bitmap = await createImageBitmap(new Blob([bytes]))
  try {
    if (!bitmap.width || !bitmap.height || bitmap.width > 16384 || bitmap.height > 16384) {
      throw new Error('Unsupported artwork dimensions.')
    }
    const canvas = document.createElement('canvas')
    canvas.width = 600
    canvas.height = 800
    const context = canvas.getContext('2d')
    if (!context) throw new Error('Cannot create artwork canvas.')
    const bounds = fit(bitmap.width, bitmap.height, canvas.width, canvas.height)
    context.fillStyle = '#171717'
    context.fillRect(0, 0, canvas.width, canvas.height)
    context.imageSmoothingQuality = 'high'
    context.drawImage(bitmap, bounds.x, bounds.y, bounds.width, bounds.height)
    return canvas.toDataURL('image/png').split(',')[1]
  } finally {
    bitmap.close()
  }
}

async function normalizeCover(bytes: Buffer): Promise<Buffer> {
  const window = getMainWindow()
  if (!window || window.isDestroyed()) throw new Error('Heroic window is unavailable.')
  // Only base64 image bytes, not a remote URL or executable input, cross into the page.
  const result: unknown = await window.webContents.executeJavaScript(
    '(' + renderCover.toString() + ')(' + JSON.stringify(bytes.toString('base64')) + ', ' + fitCover.toString() + ')'
  )
  if (typeof result !== 'string' || !result) throw new Error('Invalid rendered artwork.')
  return Buffer.from(result, 'base64')
}

/** Save a new cover atomically; failed refreshes must not damage the old file. */
async function saveCover(path: string, image: Buffer): Promise<void> {
  await mkdir(dirname(path), { recursive: true, mode: 0o700 })
  const temporary = path + '.' + randomUUID() + '.tmp'
  try {
    await writeFile(temporary, image, { mode: 0o600 })
    await rename(temporary, path)
  } finally {
    await rm(temporary, { force: true })
  }
}

/** Best-effort portrait PNG export, reusing Heroic's image cache when available. */
export async function makeCover(game: GameInfo, path: string): Promise<string | undefined> {
  for (const source of coverSources(game)) {
    try {
      const url = new URL(source)
      let image: Buffer | undefined
      if (url.protocol === 'file:') {
        image = await normalizeCover(await readImageFile(fileURLToPath(url)))
      } else if (['http:', 'https:'].includes(url.protocol) && !url.username && !url.password) {
        const digest = createHash('sha256').update(source).digest('hex')
        try {
          image = await normalizeCover(await readImageFile(join(appFolder, 'images-cache', digest)))
        } catch {
          // A partially downloaded or invalid cache entry must not prevent a fresh download.
          image = await normalizeCover(await downloadImage(url))
        }
      }
      if (!image) continue
      await saveCover(path, image)
      return path
    } catch {
      // Artwork is optional. Try another source, without exposing URLs or credentials.
    }
  }
  return undefined
}
