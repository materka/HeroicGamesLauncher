import { addHandler } from 'backend/ipc'
import { manageSunshine } from './export'

addHandler('sunshine.manage', (_event, request) => manageSunshine(request))
