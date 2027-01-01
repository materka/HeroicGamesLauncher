import { applicationPayload, gameKey, launchScript, ownedIndex, shellQuote } from './model'

describe('Sunshine export', () => {
  it('creates stable, runner-specific game keys', () => {
    expect(gameKey('gog', '123')).toBe(gameKey('gog', '123'))
    expect(gameKey('gog', '123')).not.toBe(gameKey('legendary', '123'))
    expect(gameKey('gog', 'a/b')).toMatch(/^[a-f0-9]{64}$/)
  })

  it('quotes shell arguments and encodes launch URI values', () => {
    expect(shellQuote("a'b")).toBe("'a'\\''b'")
    const script = launchScript(['/path with spaces/heroic'], 'gog', "a&b';c")
    expect(script).toContain("'/path with spaces/heroic' '--no-gui'")
    expect(script).toContain('heroic://launch?appName=a%26b%27%3Bc&runner=gog')
  })

  it('identifies only our stable command, not unrelated apps with a matching title', () => {
    const command = "'/home/me/.config/heroic/sunshine/launch/abc.sh'"
    const apps = [{ name: 'Same title', cmd: 'some-other-launcher' }, { name: 'Same title', cmd: command }]
    expect(ownedIndex(apps, command)).toBe(1)
    expect(ownedIndex(apps, 'unknown')).toBe(-1)
    expect(() => ownedIndex([...apps, { cmd: command }], command)).toThrow('duplicate')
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
