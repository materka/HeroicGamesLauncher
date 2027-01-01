const { test } = require('node:test')
const assert = require('node:assert/strict')
const { brandPackage } = require('./brand-build.cjs')

const versionNames = { stable: 'Heroic Stable', beta: 'Heroic Beta' }

test('brands stable and prerelease versions without changing SemVer precedence', () => {
  for (const version of ['3.0.0', '3.0.0-beta.3']) {
    const input = { version, versionNames, untouched: true }
    const result = brandPackage(input)
    assert.equal(result.version, version + '+sunshine')
    assert.equal(result.versionNames.stable, 'Heroic Stable - Sunshine')
    assert.equal(result.versionNames.beta, 'Heroic Beta - Sunshine')
    assert.equal(result.untouched, true)
    assert.equal(input.version, version)
    assert.equal(input.versionNames.stable, 'Heroic Stable')
  }
})

test('preserves existing metadata and is idempotent', () => {
  const result = brandPackage({ version: '3.0.0+build.9', versionNames })
  assert.equal(result.version, '3.0.0+build.9.sunshine')
  assert.deepEqual(brandPackage(result), result)
})

test('fails explicitly when upstream version schema changes', () => {
  assert.throws(() => brandPackage({ version: '3.0.0' }), /version schema changed/)
})
