import { cnbExecFileAsync } from '../cnb/cnb-exec-file'
import { parseCnbStatus } from '../cnb/cnb-response-mapping'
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

// CNB reports auth state on stdout; a failed status call is treated as unauthenticated.
export async function isCnbAuthenticated(
  probe: Pick<CommandRuntimeForAuth, 'wslTarget' | 'binary'>
): Promise<boolean> {
  try {
    const { stdout } = await (probe.wslTarget
      ? execCommandInWslOrThrow(probe.wslTarget, `${quotePosixShell('cnb')} status`)
      : cnbExecFileAsync(['status']))
    return parseCnbStatus(stdout).authenticated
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
