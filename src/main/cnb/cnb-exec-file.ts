import { execFile } from 'node:child_process'

export const DEFAULT_CNB_EXEC_TIMEOUT_MS = 30_000

const MAX_STDOUT_BYTES = 10 * 1024 * 1024

// Allowlist: build child env from scratch; only pass what cnb actually needs.
// Starts closed — add a key only when cnb requires it.
const CNB_ALLOWED_ENV_EXACT = new Set([
  'HOME',
  'USERPROFILE',
  'PATH',
  'USER',
  'USERNAME',
  'TZ',
  'TMPDIR',
  'TEMP',
  'TMP',
  'SYSTEMROOT',
  'COMSPEC'
])
const CNB_ALLOWED_ENV_PREFIXES = ['CNB_', 'LANG', 'LC_', 'XDG_', 'APPDATA', 'LOCALAPPDATA']

function isCnbEnvAllowed(key: string): boolean {
  const upper = key.toUpperCase()
  return (
    CNB_ALLOWED_ENV_EXACT.has(upper) || CNB_ALLOWED_ENV_PREFIXES.some((p) => upper.startsWith(p))
  )
}

function cnbMergedEnv(extra: Record<string, string>): NodeJS.ProcessEnv {
  const base: NodeJS.ProcessEnv = {}
  for (const [key, value] of Object.entries(process.env)) {
    if (value !== undefined && isCnbEnvAllowed(key)) {
      base[key] = value
    }
  }
  for (const [key, value] of Object.entries(extra)) {
    if (isCnbEnvAllowed(key)) {
      base[key] = value
    }
  }
  return base
}

export type CnbExecOptions = {
  cwd?: string
  env?: Record<string, string>
  timeout?: number
}

export async function cnbExecFileAsync(
  args: string[],
  options: CnbExecOptions = {}
): Promise<{ stdout: string; stderr: string }> {
  return await new Promise((resolve, reject) => {
    execFile(
      'cnb',
      args,
      {
        cwd: options.cwd,
        env: cnbMergedEnv(options.env ?? {}),
        timeout: options.timeout ?? DEFAULT_CNB_EXEC_TIMEOUT_MS,
        maxBuffer: MAX_STDOUT_BYTES
      },
      (error, stdout, stderr) => {
        // Node folds stderr into the rejection message, so callers can surface it directly.
        if (error) {
          reject(error)
          return
        }
        resolve({ stdout, stderr })
      }
    )
  })
}
