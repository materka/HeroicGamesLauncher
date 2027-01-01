import { request } from 'node:https'
import { X509Certificate } from 'node:crypto'
import { readFile, stat } from 'node:fs/promises'
import { homedir } from 'node:os'
import { isAbsolute, join } from 'node:path'
import type { SunshineConnection } from 'common/types/sunshine'
import type { SunshineApp } from './model'

const maxResponse = 2 * 1024 * 1024

async function loadCertificate(customPath?: string): Promise<Buffer> {
  const home = homedir()
  const candidates = customPath
    ? [customPath]
    : [
        join(process.env.XDG_CONFIG_HOME || join(home, '.config'), 'sunshine/credentials/cacert.pem'),
        join(home, '.config/sunshine/credentials/cacert.pem'),
        join(home, '.var/app/dev.lizardbyte.app.Sunshine/config/sunshine/credentials/cacert.pem')
      ]
  for (const path of candidates) {
    if (!isAbsolute(path)) continue
    try {
      if ((await stat(path)).size > 1024 * 1024) continue
      const pem = await readFile(path)
      new X509Certificate(pem)
      return pem
    } catch {
      // Only a valid, locally installed public Sunshine certificate is trusted.
    }
  }
  throw new Error('Cannot read Sunshine certificate. Provide the public cacert.pem path (not cakey.pem).')
}

export class SunshineClient {
  private constructor(
    private readonly connection: SunshineConnection,
    private readonly certificate: Buffer
  ) {}

  static async connect(connection: SunshineConnection): Promise<SunshineClient> {
    if (!Number.isInteger(connection.port) || connection.port < 1 || connection.port > 65535) {
      throw new Error('Enter a valid Sunshine web UI port.')
    }
    if (!connection.username || !connection.password || connection.username.includes(':')) {
      throw new Error('Enter your Sunshine username and password.')
    }
    return new SunshineClient(connection, await loadCertificate(connection.certificatePath))
  }

  private send(method: 'GET' | 'POST' | 'DELETE', path: string, data?: object): Promise<unknown> {
    const body = data ? JSON.stringify(data) : undefined
    const fingerprint = new X509Certificate(this.certificate).fingerprint256
    const auth = Buffer.from(this.connection.username + ':' + this.connection.password).toString('base64')

    return new Promise((resolve, reject) => {
      const req = request({
        hostname: '127.0.0.1',
        port: this.connection.port,
        path,
        method,
        ca: this.certificate,
        rejectUnauthorized: true,
        // Sunshine's locally generated cert can have a non-localhost CN.
        // Trust only the exact, locally selected certificate instead.
        checkServerIdentity: (_hostname, peer) =>
          peer.fingerprint256 === fingerprint ? undefined : new Error('Unexpected Sunshine TLS certificate.'),
        agent: false,
        headers: {
          Authorization: 'Basic ' + auth,
          Accept: 'application/json',
          ...(body ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body) } : {})
        }
      }, (res) => {
        const status = res.statusCode ?? 0
        if (status < 200 || status >= 300) {
          res.resume()
          reject(new Error(status === 401 || status === 403
            ? 'Sunshine rejected the login or access. Check credentials and local API access.'
            : 'Sunshine API returned HTTP ' + status + '.'))
          return
        }
        const chunks: Buffer[] = []
        let size = 0
        res.on('data', (chunk: Buffer) => {
          size += chunk.length
          if (size > maxResponse) {
            req.destroy(new Error('Sunshine response exceeded the size limit.'))
            return
          }
          chunks.push(chunk)
        })
        res.on('error', () => reject(new Error('Sunshine connection interrupted.')))
        res.on('end', () => {
          try {
            const raw = Buffer.concat(chunks).toString('utf8')
            const parsed = raw ? JSON.parse(raw) : {}
            if (parsed?.status === false || parsed?.status === 'false') {
              reject(new Error('Sunshine rejected the operation.'))
            } else {
              resolve(parsed)
            }
          } catch {
            reject(new Error('Sunshine returned an invalid response.'))
          }
        })
      })
      req.setTimeout(8000, () => req.destroy(new Error('Sunshine request timed out.')))
      // Never return raw request objects or credentials to the renderer/logs.
      req.on('error', () => reject(new Error('Cannot connect to Sunshine over trusted local HTTPS. Check that Sunshine is running, the port and its public certificate.')))
      req.end(body)
    })
  }

  async list(): Promise<SunshineApp[]> {
    const value = await this.send('GET', '/api/apps')
    if (!value || typeof value !== 'object' || !('apps' in value) ||
        !Array.isArray(value.apps) ||
        value.apps.some((entry) => !entry || typeof entry !== 'object')) {
      throw new Error('Sunshine returned an unexpected application list.')
    }
    return value.apps
  }

  async add(payload: object): Promise<void> {
    await this.send('POST', '/api/apps', payload)
  }

  /** Replaces an existing application at its API index. */
  async update(index: number, payload: SunshineApp): Promise<void> {
    if (!Number.isInteger(index) || index < 0) throw new Error('Invalid application index.')
    await this.send('POST', '/api/apps', { ...payload, index })
  }

  async remove(index: number): Promise<void> {
    if (!Number.isInteger(index) || index < 0) throw new Error('Invalid application index.')
    await this.send('DELETE', '/api/apps/' + index)
  }
}
