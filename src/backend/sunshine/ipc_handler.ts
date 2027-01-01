import { addHandler } from 'backend/ipc'
import { manageSunshine } from './export'
import { credentialState, forgetConnection } from './credentials'
import { readRegistration } from './registration'

addHandler('sunshine.manage', (_event, request) => manageSunshine(request))
addHandler('sunshine.registration', (_event, appName, runner) => readRegistration(appName, runner, manageSunshine))
addHandler('sunshine.credentials', (_event, action) => {
  if (action === 'read') return credentialState()
  if (action === 'forget') return forgetConnection()
  throw new Error('Invalid Sunshine credential operation.')
})
