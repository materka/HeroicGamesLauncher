import { createHash } from 'node:crypto'
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { runInNewContext } from 'node:vm'
import { appFolder } from 'backend/constants/paths'
import { getMainWindow } from 'backend/main_window'
import type { GameInfo } from 'common/types'
import { coverSources, fitCover, makeCover } from '../artwork'

jest.mock('backend/constants/paths', () => ({
  appFolder: require('node:fs').mkdtempSync(
    require('node:path').join(require('node:os').tmpdir(), 'heroic-sunshine-artwork-')
  )
}))
jest.mock('backend/main_window', () => ({ getMainWindow: jest.fn() }))

describe('Sunshine artwork', () => {
  const source = 'https://example.test/cover.webp'
  const game = {
    art_square: 'https://example.test/portrait.{ext}',
    art_cover: 'https://example.test/landscape.jpg',
    overrides: { art_square: source }
  } as GameInfo
  const path = join(appFolder, 'cover.png')
  const cache = join(appFolder, 'images-cache', createHash('sha256').update(source).digest('hex'))
  const webp = Buffer.from('RIFF-test-WEBP') // Sentinel payload for the mocked Chromium decoder.
  const png = Buffer.from('rendered-png')
  const drawImage = jest.fn()
  const decode = jest.fn()
  const fetchImage = jest.spyOn(globalThis, 'fetch')

  beforeEach(async () => {
    jest.clearAllMocks()
    await rm(path, { force: true })
    await rm(cache, { force: true })
    decode.mockImplementation(async (blob: Blob) => {
      if (!Buffer.from(await blob.arrayBuffer()).equals(webp)) throw new Error('Invalid image')
      return { width: 900, height: 600, close: jest.fn() }
    })
    jest.mocked(getMainWindow).mockReturnValue({
      isDestroyed: () => false,
      webContents: {
        executeJavaScript: async (script: string) => runInNewContext(script, {
          atob, Blob, Uint8Array, createImageBitmap: decode,
          document: {
            createElement: () => ({
              getContext: () => ({ fillRect: jest.fn(), drawImage }),
              toDataURL: () => 'data:image/png;base64,' + png.toString('base64')
            })
          }
        })
      }
    } as unknown as ReturnType<typeof getMainWindow>)
  })

  afterAll(async () => {
    fetchImage.mockRestore()
    await rm(appFolder, { recursive: true, force: true })
  })

  it('prefers custom artwork, then the vertical library image', () => {
    expect(coverSources(game)).toEqual([
      source, 'https://example.test/portrait.jpg', 'https://example.test/landscape.jpg'
    ])
    expect(coverSources({ ...game, overrides: { art_cover: source, art_square: source } })).toEqual(coverSources(game))
  })

  it('fits portrait, square and landscape artwork without stretching or cropping', () => {
    expect(fitCover(300, 400, 600, 800)).toEqual({ x: 0, y: 0, width: 600, height: 800 })
    expect(fitCover(400, 400, 600, 800)).toEqual({ x: 0, y: 100, width: 600, height: 600 })
    expect(fitCover(900, 600, 600, 800)).toEqual({ x: 0, y: 200, width: 600, height: 400 })
    expect(fitCover(300, 600, 600, 800)).toEqual({ x: 100, y: 0, width: 400, height: 800 })
  })

  it('passes custom WebP bytes to Chromium and draws a proportionate image on the portrait canvas', async () => {
    fetchImage.mockResolvedValue(new Response(new Uint8Array(webp)))
    expect(await makeCover(game, path)).toBe(path)
    expect(await readFile(path)).toEqual(png)
    expect(fetchImage).toHaveBeenCalledTimes(1)
    expect(fetchImage.mock.calls[0][0].toString()).toBe(source)
    expect(drawImage).toHaveBeenCalledWith(expect.anything(), 0, 200, 600, 400)
  })

  it('uses the existing Heroic cache and falls back when cached artwork cannot be decoded', async () => {
    await mkdir(join(appFolder, 'images-cache'), { recursive: true })
    await writeFile(cache, webp)
    expect(await makeCover(game, path)).toBe(path)
    expect(fetchImage).not.toHaveBeenCalled()
    await writeFile(cache, 'incomplete')
    fetchImage.mockResolvedValue(new Response(new Uint8Array(webp)))
    expect(await makeCover(game, path)).toBe(path)
    expect(fetchImage).toHaveBeenCalledTimes(1)
  })

  it('follows a normal HTTPS redirect but rejects a downgrade', async () => {
    fetchImage.mockResolvedValueOnce(new Response(null, {
      status: 302, headers: { location: '/new.webp' }
    })).mockResolvedValueOnce(new Response(new Uint8Array(webp)))
    expect(await makeCover(game, path)).toBe(path)
    expect(fetchImage.mock.calls[1][0].toString()).toBe('https://example.test/new.webp')
    fetchImage.mockClear()
    fetchImage.mockResolvedValue(new Response(null, {
      status: 302, headers: { location: 'http://example.test/insecure.webp' }
    }))
    expect(await makeCover(game, path)).toBeUndefined()
    expect(fetchImage).toHaveBeenCalledTimes(3)
  })

  it('does not destroy a previous cover if all new artwork sources fail', async () => {
    await writeFile(path, 'old-cover')
    fetchImage.mockImplementation(async () => new Response(null, { status: 404 }))
    expect(await makeCover(game, path)).toBeUndefined()
    expect(await readFile(path, 'utf8')).toBe('old-cover')
  })
})
