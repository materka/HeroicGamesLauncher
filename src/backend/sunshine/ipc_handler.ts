import { addHandler } from 'backend/ipc'
import { manageSunshine } from './export'
import { credentialState, forgetConnection } from './credentials'

addHandler('sunshine.manage', (_event, request) => manageSunshine(request))
addHandler('sunshine.credentials', (_event, action) => {
  if (action === 'read') return credentialState()
  if (action === 'forget') return forgetConnection()
  throw new Error('Invalid Sunshine credential operation.')
})
