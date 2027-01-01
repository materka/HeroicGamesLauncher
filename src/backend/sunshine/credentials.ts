import { safeStorage } from 'electron'
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { dirname, join } from 'node:path'
import { z } from 'zod'
import { appFolder } from 'backend/constants/paths'
import type {
  SunshineConnection,
  SunshineConnectionProfile,
  SunshineCredentialState
} from 'common/types/sunshine'

const credentialFile = join(appFolder, 'sunshine', 'credentials.enc')
const connectionSchema = z.object({
  port: z.number().int().min(1).max(65535),
  username: z.string().min(1).refine((value) => !value.includes(':')),
  password: z.string().min(1),
  certificatePath: z.string().optional()
})

function canRemember(): boolean {
  try {
    // Electron's basic_text backend uses a publicly known encryption password.
    return process.platform === 'linux' &&
      safeStorage.isEncryptionAvailable() &&
      ['kwallet', 'kwallet5', 'kwallet6', 'gnome_libsecret'].includes(
        safeStorage.getSelectedStorageBackend()
      )
  } catch {
    return false
  }
}

function profile(connection: SunshineConnection): SunshineConnectionProfile {
  return {
    port: connection.port,
    username: connection.username,
    certificatePath: connection.certificatePath
  }
}

async function readCiphertext(): Promise<Buffer | undefined> {
  try {
    return await readFile(credentialFile)
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined
    throw new Error('Unable to read saved Sunshine credentials.')
  }
}

function decrypt(ciphertext: Buffer): SunshineConnection {
  if (!canRemember()) throw new Error('Secure credential storage is unavailable.')
  try {
    return connectionSchema.parse(JSON.parse(safeStorage.decryptString(ciphertext)))
  } catch {
    throw new Error('Cannot unlock saved Sunshine credentials. Forget them and enter your password again.')
  }
}

/** Reads a remembered profile without initializing the keyring if no password was saved. */
export async function savedConnectionProfile(): Promise<SunshineConnectionProfile | undefined> {
  const ciphertext = await readCiphertext()
  if (!ciphertext || !canRemember()) return undefined
  return profile(decrypt(ciphertext))
}

/** Reports only non-secret settings and whether secure password saving is available. */
export async function credentialState(): Promise<SunshineCredentialState> {
  const available = canRemember()
  let hasSaved = false
  try {
    const ciphertext = await readCiphertext()
    hasSaved = !!ciphertext
    if (!ciphertext || !available) return { canRemember: available, hasSaved }
    return { canRemember: available, hasSaved, profile: profile(decrypt(ciphertext)) }
  } catch {
    return {
      canRemember: available,
      hasSaved,
      message: 'Cannot read saved Sunshine credentials. Enter your password again.'
    }
  }
}

/** Uses the stored password only for its original connection profile. */
export async function resolveConnection(connection: SunshineConnection): Promise<SunshineConnection> {
  if (connection.password) return connection
  const ciphertext = await readCiphertext()
  if (!ciphertext) throw new Error('Enter your Sunshine username and password.')
  const saved = decrypt(ciphertext)
  if (saved.port !== connection.port ||
      saved.username !== connection.username ||
      (saved.certificatePath ?? '') !== (connection.certificatePath ?? '')) {
    throw new Error('Enter a password for the changed Sunshine connection settings.')
  }
  return saved
}

/** Persists an explicitly requested, successfully authenticated connection. No plaintext fallback. */
export async function rememberConnection(connection: SunshineConnection): Promise<void> {
  if (!canRemember()) throw new Error('Secure credential storage is unavailable.')
  const validated = connectionSchema.parse(connection)
  const ciphertext = safeStorage.encryptString(JSON.stringify(validated))
  const temporary = credentialFile + '.' + randomUUID()
  await mkdir(dirname(credentialFile), { recursive: true, mode: 0o700 })
  try {
    await writeFile(temporary, ciphertext, { mode: 0o600, flag: 'wx' })
    await rename(temporary, credentialFile)
  } finally {
    await rm(temporary, { force: true })
  }
}

/** Removes persisted credentials even if the desktop keyring is unavailable. */
export async function forgetConnection(): Promise<SunshineCredentialState> {
  await rm(credentialFile, { force: true })
  return credentialState()
}
