import { makeHandlerInvoker } from '../ipc'

export const manageSunshine = makeHandlerInvoker('sunshine.manage')

export const sunshineCredentials = makeHandlerInvoker('sunshine.credentials')

export const sunshineRegistration = makeHandlerInvoker('sunshine.registration')
