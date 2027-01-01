const fs = require('node:fs')
const path = require('node:path')

function configureRpm(config, runNumber) {
  if (!/^\d+$/.test(runNumber)) {
    throw new Error('Invalid CI run number for RPM release.')
  }
  if (!config.rpm || !Array.isArray(config.rpm.fpm)) {
    throw new Error('Heroic RPM configuration changed; review fork packaging.')
  }
  const fpm = [...config.rpm.fpm]
  for (const stock of ['heroic-games-launcher', 'heroic']) {
    if (!fpm.some((value, i) => value === '--conflicts' && fpm[i + 1] === stock)) {
      fpm.push('--conflicts', stock)
    }
  }
  return {
    ...config,
    buildNumber: '1.sunshine.' + runNumber,
    rpm: { ...config.rpm, packageName: 'heroic-sunshine', fpm }
  }
}

if (require.main === module) {
  // Only modify the disposable CI checkout, never upstream-tracked config.
  const yaml = require('js-yaml')
  const configPath = path.resolve(__dirname, '../../electron-builder.yml')
  const config = yaml.load(fs.readFileSync(configPath, 'utf8'))
  const branded = configureRpm(config, process.env.GITHUB_RUN_NUMBER || '0')
  fs.writeFileSync(configPath, yaml.dump(branded, { lineWidth: -1 }))
  console.log('RPM package:', branded.rpm.packageName, 'release:', branded.buildNumber)
}

module.exports = { configureRpm }
