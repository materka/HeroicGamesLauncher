import {
  applicationPayload, canRefreshCover, gameKey, legacyLauncherCommand, ownedIndex,
  sunshineLaunchArguments, sunshineLaunchCommand
} from '../model'

describe('Sunshine export', () => {
  it('creates stable, runner-specific game keys', () => {
    expect(gameKey('gog', '123')).toBe(gameKey('gog', '123'))
    expect(gameKey('gog', '123')).not.toBe(gameKey('legendary', '123'))
    expect(gameKey('gog', 'a/b')).toMatch(/^[a-f0-9]{64}$/)
  })

  it('creates a direct Sunshine command using double-quoted arguments and encoded URI values', () => {
    expect(sunshineLaunchCommand(['/path with spaces/heroic'], 'gog', "a&b';c")).toBe(
      '"/path with spaces/heroic" --no-gui "heroic://launch?appName=a%26b%27%3Bc&runner=gog&gui=false&source=heroic-sunshine"'
    )
    expect(sunshineLaunchCommand(['flatpak', 'run', 'com.heroicgameslauncher.hgl'], 'gog', '123')).toContain(
      '"flatpak" "run" "com.heroicgameslauncher.hgl" --no-gui'
    )
    expect(() => sunshineLaunchCommand(['/path/with"quote'], 'gog', '123')).toThrow()
  })

  it('recognizes marked commands after a launcher path changes and legacy shell-quoted wrappers', () => {
    const args = sunshineLaunchArguments('gog', '123')
    const legacy = legacyLauncherCommand('/home/me/heroic/launch.sh')
    const old = sunshineLaunchCommand(['/old/heroic'], 'gog', '123')
    const current = sunshineLaunchCommand(['/new/heroic'], 'gog', '123')
    expect(ownedIndex([{ cmd: legacy }], args, legacy)).toBe(0)
    expect(ownedIndex([{ cmd: old }], args, legacy)).toBe(0)
    expect(ownedIndex([{ cmd: current }], args, legacy)).toBe(0)
    expect(() => ownedIndex([{ cmd: legacy }, { cmd: current }], args, legacy)).toThrow('duplicate')
  })

  it('does not claim manually configured apps for the same game or another game', () => {
    const args = sunshineLaunchArguments('gog', '123')
    const legacy = legacyLauncherCommand('/home/me/heroic/launch.sh')
    const apps = [
      { name: 'Same title', cmd: 'some-other-launcher' },
      { name: 'Same title', cmd: '"heroic" --no-gui "heroic://launch?appName=123&runner=gog"' },
      { name: 'Other game', cmd: sunshineLaunchCommand(['heroic'], 'gog', '456') },
      { name: 'Same title', cmd: sunshineLaunchCommand(['heroic'], 'gog', '123') }
    ]
    expect(ownedIndex(apps, args, legacy)).toBe(3)
    expect(ownedIndex(apps.slice(0, 3), args, legacy)).toBe(-1)
  })

  it('refreshes only missing or Heroic-managed covers, preserving custom Sunshine artwork', () => {
    const path = '/managed/cover.png'
    expect(canRefreshCover(undefined, path)).toBe(true)
    expect(canRefreshCover({ 'image-path': '' }, path)).toBe(true)
    expect(canRefreshCover({ 'image-path': path }, path)).toBe(true)
    expect(canRefreshCover({ 'image-path': '/custom/art.png' }, path)).toBe(false)
  })

  it('preserves global Sunshine preparation commands and enables process tracking', () => {
    const app = applicationPayload('Game', 'command', '/cover.png')
    expect(app.index).toBe(-1)
    expect(app['exclude-global-prep-cmd']).toBe(false)
    expect(app['wait-all']).toBe(true)
    expect(app['auto-detach']).toBe(true)
    expect(app['image-path']).toBe('/cover.png')
  })
})
