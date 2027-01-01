// Fork-only build branding. Do not commit generated package.json changes.
const fs = require('node:fs')
const path = require('node:path')

function brandPackage(pkg) {
  if (typeof pkg.version !== 'string' || !pkg.versionNames ||
      typeof pkg.versionNames.stable !== 'string' ||
      typeof pkg.versionNames.beta !== 'string') {
    throw new Error('Heroic version schema changed; review Sunshine branding.')
  }

  const [version, metadata] = pkg.version.split('+')
  const identifiers = metadata ? metadata.split('.') : []
  if (!identifiers.includes('sunshine')) identifiers.push('sunshine')

  const markName = (name) =>
    name.endsWith(' - Sunshine') ? name : name + ' - Sunshine'

  return {
    ...pkg,
    version: version + '+' + identifiers.join('.'),
    versionNames: {
      ...pkg.versionNames,
      stable: markName(pkg.versionNames.stable),
      beta: markName(pkg.versionNames.beta)
    }
  }
}

if (require.main === module) {
  const packagePath = path.resolve(__dirname, '../../package.json')
  const pkg = JSON.parse(fs.readFileSync(packagePath, 'utf8'))
  const branded = brandPackage(pkg)
  fs.writeFileSync(packagePath, JSON.stringify(branded, null, 2) + '\n')
  console.log('Sunshine build version:', branded.version)
}

module.exports = { brandPackage }
