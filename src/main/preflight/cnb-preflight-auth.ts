import { CnbHttpClient } from '../cnb/cnb-http-client'
import {
  execCommandInWslOrThrow,
  execLocalPreflightCommandOrThrow
} from '../ipc/preflight/preflight-command-exec'
import { quotePosixShell } from '../../shared/shell/launch/shell-argument-quoting'
import type { WslPreflightTarget } from '../ipc/preflight/preflight-wsl-agent-detection'

type CommandRuntimeForAuth = {
  wslTarget?: WslPreflightTarget
  binary?: string
}

// Probe GET /user with the token; any non-error response means authenticated.
export async function isCnbAuthenticated(
  _probe: Pick<CommandRuntimeForAuth, 'wslTarget' | 'binary'>,
  token?: string
): Promise<boolean> {
  if (!token) {
    return false
  }
  try {
    const client = new CnbHttpClient({ token })
    const { error } = await client.get('/user')
    return !error
  } catch {
    return false
  }
}

// glab versions split auth status across stdout/stderr; inspect both.
export async function isGlabAuthenticated(
  probe: Pick<CommandRuntimeForAuth, 'wslTarget' | 'binary'>
): Promise<boolean> {
  try {
    await (probe.wslTarget
      ? execCommandInWslOrThrow(probe.wslTarget, `${quotePosixShell('glab')} auth status`)
      : execLocalPreflightCommandOrThrow(probe.binary ?? 'glab', ['auth', 'status'], {
          configuredProxy: true
        }))
    return true
  } catch (error) {
    const stdout = (error as { stdout?: string }).stdout ?? ''
    const stderr = (error as { stderr?: string }).stderr ?? ''
    const output = `${stdout}\n${stderr}`
    return output.includes('Logged in')
  }
}
