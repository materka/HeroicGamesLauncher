import { readRegistration, recordRegistration } from '../registration'
import { rememberedConnectionProfile } from '../credentials'
import type { SunshineRequest, SunshineResult } from 'common/types/sunshine'

jest.mock('../credentials', () => ({ rememberedConnectionProfile: jest.fn() }))

const success = (exported: boolean): SunshineResult => ({ success: true, exported, message: 'Confirmed' })
const failed: SunshineResult = { success: false, message: 'Unavailable' }
const check = jest.fn<Promise<SunshineResult>, [SunshineRequest]>()
const mockProfile = jest.mocked(rememberedConnectionProfile)

const linuxDescribe = process.platform === 'linux' ? describe : describe.skip

linuxDescribe('Sunshine game menu registration', () => {
  beforeEach(() => {
    mockProfile.mockResolvedValue(undefined)
    check.mockResolvedValue(failed)
  })

  it('switches the confirmed state from unknown to exported to removed without saving credentials', async () => {
    expect(await readRegistration('menu-state', 'gog', check)).toBeUndefined()
    recordRegistration('menu-state', 'gog', success(true))
    expect(await readRegistration('menu-state', 'gog', check)).toBe(true)
    recordRegistration('menu-state', 'gog', success(false))
    expect(await readRegistration('menu-state', 'gog', check)).toBe(false)
    expect(check).not.toHaveBeenCalled()
  })

  it('does not confuse runners or games, or clear a confirmed state after a failed operation', async () => {
    recordRegistration('game-id', 'legendary', success(true))
    recordRegistration('game-id', 'legendary', failed)
    expect(await readRegistration('game-id', 'legendary', check)).toBe(true)
    expect(await readRegistration('game-id', 'gog', check)).toBeUndefined()
    expect(await readRegistration('other-id', 'legendary', check)).toBeUndefined()
  })

  it('checks a remembered profile without exposing the saved password and detects external removal', async () => {
    const profile = { username: 'test-user', port: 47990 }
    mockProfile.mockResolvedValue(profile)
    recordRegistration('saved-game', 'gog', success(true))
    check.mockResolvedValue(success(false))
    expect(await readRegistration('saved-game', 'gog', check)).toBe(false)
    expect(check).toHaveBeenCalledWith({
      action: 'check', appName: 'saved-game', runner: 'gog',
      connection: { ...profile, password: '' }
    })
    mockProfile.mockResolvedValue(undefined)
    expect(await readRegistration('saved-game', 'gog', check)).toBe(false)
  })

  it('retains the last confirmed status if the keyring or Sunshine becomes unavailable', async () => {
    recordRegistration('offline-game', 'gog', success(true))
    mockProfile.mockRejectedValue(new Error('Keyring locked'))
    expect(await readRegistration('offline-game', 'gog', check)).toBe(true)
    mockProfile.mockResolvedValue({ username: 'test-user', port: 47990 })
    expect(await readRegistration('offline-game', 'gog', check)).toBe(true)
  })
})
