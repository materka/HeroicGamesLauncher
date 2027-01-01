import { useEffect, useId, useState } from 'react'
import { Alert, Dialog, DialogActions, DialogContent, DialogTitle, Stack } from '@mui/material'
import { WbSunny as SunshineIcon } from '@mui/icons-material'
import { TextInputField } from 'frontend/components/UI'
import type { Runner } from 'common/types'
import {
  supportsSunshineRunner,
  type SunshineAction,
  type SunshineCredentialState,
  type SunshineRememberScope,
  type SunshineResult
} from 'common/types/sunshine'

interface Props {
  appName: string
  runner: Runner
  isInstalled: boolean
  title: string
  isLinux: boolean
}

export default function SunshineMenuItem({ appName, runner, isInstalled, title, isLinux }: Props) {
  const id = useId()
  const [open, setOpen] = useState(false)
  const [port, setPort] = useState('47990')
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [certificatePath, setCertificatePath] = useState('')
  const [credentials, setCredentials] = useState<SunshineCredentialState>()
  const [remember, setRemember] = useState<SunshineRememberScope | 'none'>('none')
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<SunshineResult>()

  const [registration, setRegistration] = useState<{ appName: string; runner: Runner; exported?: boolean }>()
  const supported = isLinux && supportsSunshineRunner(runner)
  const exported = registration?.appName === appName && registration.runner === runner
    ? registration.exported
    : undefined

  useEffect(() => {
    if (!supported || open) return
    let cancelled = false
    void window.api.sunshineRegistration(appName, runner).then((status) => {
      if (!cancelled) setRegistration({ appName, runner, exported: status })
    }).catch(() => {
      // An unavailable status check must not overwrite previously confirmed state.
    })
    return () => { cancelled = true }
  }, [appName, runner, supported, open])

  if (!supported) return null

  async function openDialog() {
    setOpen(true)
    setBusy(true)
    setPassword('')
    setResult(undefined)
    setRemember('none')
    setCredentials(undefined)
    try {
      const state = await window.api.sunshineCredentials('read')
      setCredentials(state)
      if (state.profile) {
        setPort(String(state.profile.port))
        setUsername(state.profile.username)
        setCertificatePath(state.profile.certificatePath ?? '')
      }
    } catch {
      setCredentials({ canRememberPermanently: false, hasRemembered: false })
    } finally {
      setBusy(false)
    }
  }

  const close = () => {
    if (busy) return
    setOpen(false)
    setPassword('')
    setResult(undefined)
  }

  async function forget() {
    setBusy(true)
    setResult(undefined)
    try {
      setCredentials(await window.api.sunshineCredentials('forget'))
      setRemember('none')
      setPassword('')
    } catch {
      setResult({ success: false, message: 'Unable to forget the saved password.' })
    } finally {
      setBusy(false)
    }
  }

  async function run(action: SunshineAction) {
    setBusy(true)
    setResult(undefined)
    try {
      const outcome = await window.api.manageSunshine({
        action, appName, runner,
        connection: { port: Number(port), username, password, certificatePath: certificatePath.trim() || undefined },
        rememberPassword: remember !== 'none' && password ? remember : undefined
      })
      setResult(outcome)
      if (outcome.success) {
        setRegistration({ appName, runner, exported: outcome.exported })
      }
      if (outcome.success && remember !== 'none' && password) {
        try {
          setCredentials(await window.api.sunshineCredentials('read'))
        } catch {
          setCredentials(undefined)
        }
      }
    } catch {
      setResult({ success: false, message: 'Unable to communicate with the Sunshine integration.' })
    } finally {
      setBusy(false)
    }
  }

  const saved = credentials?.profile
  const canUseSaved = !!saved && saved.port === Number(port) &&
    saved.username === username && (saved.certificatePath ?? '') === certificatePath.trim()
  const ready = !busy && !!username && !username.includes(':') &&
    (!!password || canUseSaved) && Number.isInteger(Number(port)) &&
    Number(port) >= 1 && Number(port) <= 65535

  return (
    <>
      <button
        type="button"
        className="link button is-text is-link buttonWithIcon"
        onClick={() => void openDialog()}
      >
        <SunshineIcon />
        {exported ? 'Remove from Sunshine' : isInstalled ? 'Add to Sunshine' : 'Manage Sunshine export'}
      </button>
      <Dialog
        open={open}
        onClose={close}
        fullWidth
        maxWidth="sm"
        aria-labelledby={id + '-title'}
        PaperProps={{ sx: { background: 'var(--modal-background)', color: 'var(--text-default)' } }}
      >
        <DialogTitle id={id + '-title'}>Sunshine: {title}</DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ pt: 1, '& .textInputFieldWrapper input': { color: 'var(--text-default)' } }}>
            <p>Connect to Sunshine on this computer (127.0.0.1).</p>
            <TextInputField htmlId={id + '-port'} label="Sunshine web UI port" value={port} onChange={setPort} inputMode="numeric" disabled={busy} />
            <TextInputField htmlId={id + '-username'} label="Username" autoComplete="off" value={username} onChange={setUsername} disabled={busy} />
            <TextInputField htmlId={id + '-password'} label="Password" type="password" autoComplete="off" value={password} onChange={setPassword} disabled={busy} placeholder={canUseSaved ? (credentials?.scope === 'session' ? 'Session password (leave blank to use)' : 'Saved password (leave blank to use)') : ''} />
            <TextInputField htmlId={id + '-certificate'} label="Public certificate path (optional)" value={certificatePath} onChange={setCertificatePath} disabled={busy} />
            <span style={{ color: 'var(--text-secondary)', fontSize: 'var(--text-sm)' }}>
              Leave blank to use Sunshine's default local cacert.pem.
            </span>
            <fieldset disabled={busy || !password} style={{ display: 'grid', gap: '8px', border: 0, padding: 0, margin: 0 }}>
              <legend>Remember entered password after a successful connection</legend>
              <label style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <input type="radio" name={id + '-remember'} checked={remember === 'none'} onChange={() => setRemember('none')} />
                Don't remember
              </label>
              <label style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <input type="radio" name={id + '-remember'} checked={remember === 'session'} onChange={() => setRemember('session')} />
                Remember for this session
              </label>
              <label style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <input type="radio" name={id + '-remember'} checked={remember === 'permanent'} onChange={() => setRemember('permanent')} disabled={!credentials?.canRememberPermanently} />
                Remember permanently
              </label>
            </fieldset>
            {credentials && !credentials.canRememberPermanently && (
              <span style={{ color: 'var(--text-secondary)' }}>
                Secure permanent storage is unavailable. You can remember the password for this session without saving it to disk.
              </span>
            )}
            {credentials?.profile && (
              <span style={{ color: 'var(--text-secondary)' }}>
                {credentials.scope === 'session' ? 'Password remembered until Heroic exits.' : 'Password stored securely.'}
              </span>
            )}
            {credentials?.hasRemembered && (
              <button type="button" className="button outline" onClick={() => void forget()} disabled={busy}>
                Forget remembered password
              </button>
            )}
            {credentials?.message && <Alert severity="warning">{credentials.message}</Alert>}
            {result && <Alert severity={result.success ? 'success' : 'error'}>{result.message}</Alert>}
          </Stack>
        </DialogContent>
        <DialogActions sx={{ flexWrap: 'wrap', gap: 1, p: 2 }}>
          <button type="button" className="button outline" onClick={close} disabled={busy}>Close</button>
          <button type="button" className="button outline" onClick={() => void run('check')} disabled={!ready}>Check</button>
          <button type="button" className="button is-danger" onClick={() => void run('remove')} disabled={!ready || (result?.success && !result.exported)}>Remove</button>
          <button type="button" className="button is-primary" onClick={() => void run('add')} disabled={!ready || !isInstalled}>{busy ? 'Working…' : 'Add / refresh'}</button>
        </DialogActions>
      </Dialog>
    </>
  )
}
