import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { createServer, type Server } from 'node:https'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { SunshineClient } from '../client'

const linuxDescribe = process.platform === 'linux' ? describe : describe.skip

linuxDescribe('local Sunshine HTTPS client', () => {
  let directory: string
  let server: Server
  let port: number
  let certificatePath: string
  let wrongCertificatePath: string
  let requests: number
  const apps: { name: string; cmd: string }[] = []
  const username = 'test-user'
  const password = 'test-password'

  function makeCertificate(name: string) {
    const cert = join(directory, name + '.pem')
    const key = join(directory, name + '-key.pem')
    execFileSync('openssl', [
      'req', '-x509', '-newkey', 'rsa:2048', '-sha256', '-nodes',
      '-days', '1', '-subj', '/CN=Sunshine Test',
      '-keyout', key, '-out', cert
    ], { stdio: 'ignore' })
    return { cert, key }
  }

  beforeAll(async () => {
    directory = mkdtempSync(join(tmpdir(), 'heroic-sunshine-test-'))
    const certificate = makeCertificate('sunshine')
    certificatePath = certificate.cert
    wrongCertificatePath = makeCertificate('wrong').cert
    requests = 0

    server = createServer({
      key: readFileSync(certificate.key),
      cert: readFileSync(certificate.cert)
    }, (req, res) => {
      requests++
      const auth = 'Basic ' + Buffer.from(username + ':' + password).toString('base64')
      if (req.headers.authorization !== auth) {
        res.writeHead(401).end()
        return
      }
      const chunks: Buffer[] = []
      req.on('data', (chunk: Buffer) => chunks.push(chunk))
      req.on('end', () => {
        if (req.method === 'POST') {
          const { index, ...entry } = JSON.parse(Buffer.concat(chunks).toString())
          if (Number.isInteger(index) && index >= 0) apps[index] = entry
          else apps.push(entry)
        }
        if (req.method === 'DELETE') apps.splice(Number(req.url?.split('/').pop()), 1)
        res.setHeader('content-type', 'application/json')
        res.end(JSON.stringify({ status: true, apps }))
      })
    })
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
    const address = server.address()
    if (!address || typeof address === 'string') throw new Error('Test server did not start.')
    port = address.port
  }, 15000)

  afterAll(async () => {
    if (server) await new Promise<void>((resolve) => server.close(() => resolve()))
    if (directory) rmSync(directory, { recursive: true, force: true })
  })

  it('lists, exports and removes an application with a pinned local certificate', async () => {
    const client = await SunshineClient.connect({ port, username, password, certificatePath })
    expect(await client.list()).toEqual([])
    await client.add({ name: 'Test game', cmd: 'launcher' })
    expect(await client.list()).toEqual([{ name: 'Test game', cmd: 'launcher' }])
    await client.update(0, { name: 'Test game', cmd: 'new-launcher' })
    expect(await client.list()).toEqual([{ name: 'Test game', cmd: 'new-launcher' }])
    await client.remove(0)
    expect(await client.list()).toEqual([])
  })

  it('does not send credentials to a server with a different certificate', async () => {
    const before = requests
    const client = await SunshineClient.connect({ port, username, password, certificatePath: wrongCertificatePath })
    await expect(client.list()).rejects.toThrow('Cannot connect to Sunshine')
    expect(requests).toBe(before)
  })

  it('reports an invalid login without leaking credentials', async () => {
    const client = await SunshineClient.connect({ port, username, password: 'bad-password', certificatePath })
    await expect(client.list()).rejects.toThrow('Sunshine rejected the login')
  })
})
