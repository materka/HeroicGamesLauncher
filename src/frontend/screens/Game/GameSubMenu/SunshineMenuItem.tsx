import { useState } from 'react'
import { Alert, Button, Dialog, DialogActions, DialogContent, DialogTitle, Stack, TextField } from '@mui/material'
import { WbSunny as SunshineIcon } from '@mui/icons-material'
import type { Runner } from 'common/types'
import { supportsSunshineRunner, type SunshineAction, type SunshineResult } from 'common/types/sunshine'

interface Props {
  appName: string
  runner: Runner
  isInstalled: boolean
  title: string
  isLinux: boolean
}

export default function SunshineMenuItem({ appName, runner, isInstalled, title, isLinux }: Props) {
  const [open, setOpen] = useState(false)
  const [port, setPort] = useState('47990')
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [certificatePath, setCertificatePath] = useState('')
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<SunshineResult>()

  if (!isLinux || !supportsSunshineRunner(runner)) return null

  const close = () => {
    if (busy) return
    setOpen(false)
    setPassword('')
    setResult(undefined)
  }

  async function run(action: SunshineAction) {
    setBusy(true)
    setResult(undefined)
    try {
      setResult(await window.api.manageSunshine({
        action, appName, runner,
        connection: { port: Number(port), username, password, certificatePath: certificatePath.trim() || undefined }
      }))
    } catch {
      setResult({ success: false, message: 'Unable to communicate with the Sunshine integration.' })
    } finally {
      setBusy(false)
    }
  }

  const ready = !busy && !!username && !!password && Number.isInteger(Number(port)) && Number(port) >= 1 && Number(port) <= 65535

  return (
    <>
      <button
        type="button"
        className="link button is-text is-link buttonWithIcon"
        onClick={() => setOpen(true)}
      >
        <SunshineIcon />
        {isInstalled ? 'Add to Sunshine' : 'Manage Sunshine export'}
      </button>
      <Dialog open={open} onClose={close} fullWidth maxWidth="sm">
        <DialogTitle>Sunshine: {title}</DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ pt: 1 }}>
            <Alert severity="info">
              Connect to Sunshine on this computer (127.0.0.1). Your password is only used for this dialog and is not saved.
            </Alert>
            <TextField label="Sunshine web UI port" value={port} onChange={(e) => setPort(e.target.value)} type="number" disabled={busy} />
            <TextField label="Username" autoComplete="off" value={username} onChange={(e) => setUsername(e.target.value)} disabled={busy} />
            <TextField label="Password" type="password" autoComplete="off" value={password} onChange={(e) => setPassword(e.target.value)} disabled={busy} />
            <TextField label="Public certificate path (optional)" value={certificatePath} onChange={(e) => setCertificatePath(e.target.value)} disabled={busy} helperText="Leave blank to use Sunshine's default local cacert.pem." />
            {result && <Alert severity={result.success ? 'success' : 'error'}>{result.message}</Alert>}
          </Stack>
        </DialogContent>
        <DialogActions sx={{ flexWrap: 'wrap', gap: 1 }}>
          <Button onClick={close} disabled={busy}>Close</Button>
          <Button onClick={() => void run('check')} disabled={!ready}>Check</Button>
          <Button color="error" onClick={() => void run('remove')} disabled={!ready || (result?.success && !result.exported)}>Remove</Button>
          <Button variant="contained" onClick={() => void run('add')} disabled={!ready || !isInstalled}>{busy ? 'Working…' : 'Add / refresh'}</Button>
        </DialogActions>
      </Dialog>
    </>
  )
}
