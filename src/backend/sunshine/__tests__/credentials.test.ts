import { readFile, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { safeStorage } from 'electron'
import { appFolder } from 'backend/constants/paths'
import { credentialState, forgetConnection, rememberConnection, rememberSessionConnection, resolveConnection, rememberedConnectionProfile } from '../credentials'

jest.mock('backend/constants/paths', () => ({
  appFolder: require('node:fs').mkdtempSync(
    require('node:path').join(require('node:os').tmpdir(), 'heroic-sunshine-credentials-')
  )
}))
jest.mock('electron', () => ({
  safeStorage: {
    isEncryptionAvailable: jest.fn(),
    getSelectedStorageBackend: jest.fn(),
    encryptString: jest.fn(),
    decryptString: jest.fn()
  }
}))

const linuxDescribe = process.platform === 'linux' ? describe : describe.skip
const connection = { port: 47990, username: 'test-user', password: 'test-password' }

linuxDescribe('Sunshine saved credentials', () => {
  const mockStorage = jest.mocked(safeStorage)
  const ciphertext = Buffer.from('mock-ciphertext')
  const file = join(appFolder, 'sunshine', 'credentials.enc')

  beforeEach(async () => {
    await forgetConnection()
    jest.clearAllMocks()
    mockStorage.isEncryptionAvailable.mockReturnValue(true)
    mockStorage.getSelectedStorageBackend.mockReturnValue('kwallet6')
    mockStorage.encryptString.mockReturnValue(ciphertext)
    mockStorage.decryptString.mockReturnValue(JSON.stringify(connection))
  })

  afterAll(async () => {
    await rm(appFolder, { recursive: true, force: true })
  })

  it('does not initialize the keyring to check menu status when no password was saved', async () => {
    expect(await rememberedConnectionProfile()).toBeUndefined()
    expect(mockStorage.isEncryptionAvailable).not.toHaveBeenCalled()
  })

  it('stores ciphertext only and exposes connection settings without the password', async () => {
    await rememberConnection(connection)
    expect(await readFile(file)).toEqual(ciphertext)
    expect(await credentialState()).toEqual({
      canRememberPermanently: true, hasRemembered: true, scope: 'permanent',
      profile: { port: 47990, username: 'test-user', certificatePath: undefined }
    })
    expect(await rememberedConnectionProfile()).toEqual({ port: 47990, username: 'test-user', certificatePath: undefined })
    expect(await resolveConnection({ ...connection, password: '' })).toEqual(connection)
  })

  it('remembers a password for the session without a keyring or disk writes', async () => {
    mockStorage.isEncryptionAvailable.mockReturnValue(false)
    rememberSessionConnection(connection)
    expect(await credentialState()).toEqual({
      canRememberPermanently: false, hasRemembered: true, scope: 'session',
      profile: { port: 47990, username: 'test-user', certificatePath: undefined }
    })
    expect(await rememberedConnectionProfile()).toEqual({ port: 47990, username: 'test-user', certificatePath: undefined })
    expect(await resolveConnection({ ...connection, password: '' })).toEqual(connection)
    await expect(resolveConnection({ ...connection, username: 'other', password: '' })).rejects.toThrow('changed Sunshine connection settings')
    await expect(readFile(file)).rejects.toMatchObject({ code: 'ENOENT' })
    expect(mockStorage.encryptString).not.toHaveBeenCalled()
    expect(await forgetConnection()).toEqual({ canRememberPermanently: false, hasRemembered: false })
    await expect(resolveConnection({ ...connection, password: '' })).rejects.toThrow('Enter your Sunshine username and password')
  })

  it('uses the session profile in preference to a prior permanent profile and forgets both', async () => {
    await rememberConnection(connection)
    const session = { ...connection, username: 'different-user', password: 'session-password' }
    rememberSessionConnection(session)
    expect(await resolveConnection({ ...session, password: '' })).toEqual(session)
    expect(await readFile(file)).toEqual(ciphertext)
    await expect(resolveConnection({ ...connection, password: '' })).rejects.toThrow('changed Sunshine connection settings')
    await forgetConnection()
    await expect(readFile(file)).rejects.toMatchObject({ code: 'ENOENT' })
    expect(await rememberedConnectionProfile()).toBeUndefined()
  })

  it('refuses Electron basic_text storage even if encryption is reported as available', async () => {
    mockStorage.getSelectedStorageBackend.mockReturnValue('basic_text')
    await expect(rememberConnection(connection)).rejects.toThrow('Secure credential storage is unavailable')
    expect(mockStorage.encryptString).not.toHaveBeenCalled()
    expect(await credentialState()).toEqual({ canRememberPermanently: false, hasRemembered: false })
  })

  it('does not use a saved password with modified settings', async () => {
    await rememberConnection(connection)
    const blank = { ...connection, password: '' }
    for (const changed of [{ port: 12345 }, { username: 'other' }, { certificatePath: '/other.pem' }]) {
      await expect(resolveConnection({ ...blank, ...changed })).rejects.toThrow('changed Sunshine connection settings')
    }
    expect(await resolveConnection({ ...connection, port: 12345 })).toEqual({ ...connection, port: 12345 })
  })

  it('permits forgetting even when secure storage is unavailable', async () => {
    await rememberConnection(connection)
    mockStorage.isEncryptionAvailable.mockReturnValue(false)
    expect(await credentialState()).toEqual({ canRememberPermanently: false, hasRemembered: true, scope: 'permanent' })
    expect(await forgetConnection()).toEqual({ canRememberPermanently: false, hasRemembered: false })
    await expect(resolveConnection({ ...connection, password: '' })).rejects.toThrow('Enter your Sunshine username and password')
  })

  it('does not expose malformed encrypted data', async () => {
    await rememberConnection(connection)
    mockStorage.decryptString.mockReturnValue('invalid contents')
    expect(await credentialState()).toMatchObject({ canRememberPermanently: true, hasRemembered: true, message: expect.any(String) })
    await expect(resolveConnection({ ...connection, password: '' })).rejects.toThrow('Cannot unlock saved Sunshine credentials')
  })
})
