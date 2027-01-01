import type { Runner } from 'common/types'

export type SunshineAction = 'check' | 'add' | 'remove'

export interface SunshineConnection {
  port: number
  username: string
  password: string
  certificatePath?: string
}

/** Connection settings safe to expose to the renderer; never includes the stored password. */
export type SunshineConnectionProfile = Omit<SunshineConnection, 'password'>

export interface SunshineCredentialState {
  canRemember: boolean
  hasSaved: boolean
  profile?: SunshineConnectionProfile
  message?: string
}

export interface SunshineRequest {
  action: SunshineAction
  appName: string
  runner: Runner
  connection: SunshineConnection
  rememberPassword?: boolean
}

export type SunshineResult =
  | { success: true; exported: boolean; message: string }
  | { success: false; message: string }

export function supportsSunshineRunner(runner: Runner): boolean {
  return ['legendary', 'gog', 'nile', 'sideload'].includes(runner)
}
