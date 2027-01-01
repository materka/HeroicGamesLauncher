const { test } = require('node:test')
const assert = require('node:assert/strict')
const { configureRpm } = require('./configure-rpm.cjs')

test('uses a distinct RPM identity and preserves upstream settings', () => {
  const input = {
    appId: 'com.heroicgameslauncher.hgl',
    productName: 'Heroic',
    rpm: { fpm: ['--rpm-rpmbuild-define', '_build_id_links none'] }
  }
  const result = configureRpm(input, '42')
  assert.equal(result.rpm.packageName, 'heroic-sunshine')
  assert.equal(result.buildNumber, '1.sunshine.42')
  assert.equal(result.appId, input.appId)
  assert.equal(result.productName, 'Heroic')
  assert.deepEqual(result.rpm.fpm, [
    '--rpm-rpmbuild-define', '_build_id_links none',
    '--conflicts', 'heroic-games-launcher', '--conflicts', 'heroic'
  ])
  assert.equal(input.rpm.packageName, undefined)
  assert.deepEqual(configureRpm(result, '42'), result)
})

test('fails safely on changed upstream format or invalid run number', () => {
  assert.throws(() => configureRpm({}, '42'))
  assert.throws(() => configureRpm({ rpm: { fpm: [] } }, 'bad'))
})
