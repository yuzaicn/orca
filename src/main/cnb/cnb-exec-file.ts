import { execFile } from 'node:child_process'

export const DEFAULT_CNB_EXEC_TIMEOUT_MS = 30_000

const MAX_STDOUT_BYTES = 10 * 1024 * 1024

// exec-file may receive extra env from caller data; block variables that can
// hijack the cnb process (loader/runtime injection) before merging.
const BLOCKED_ENV_KEYS = new Set([
  'LD_PRELOAD',
  'LD_LIBRARY_PATH',
  'DYLD_INSERT_LIBRARIES',
  'DYLD_LIBRARY_PATH',
  'NODE_OPTIONS',
  'NODE_PATH',
  'BASH_ENV',
  'ENV',
  'PYTHONPATH',
  'PERL5OPT',
  'RUBYOPT',
  'GIT_SSH_COMMAND',
  'GIT_CONFIG'
])

function cnbMergedEnv(extra: Record<string, string>): NodeJS.ProcessEnv {
  const merged: NodeJS.ProcessEnv = { ...process.env }
  for (const [key, value] of Object.entries(extra)) {
    if (BLOCKED_ENV_KEYS.has(key.toUpperCase())) {
      continue
    }
    merged[key] = value
  }
  return merged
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
        env: options.env ? cnbMergedEnv(options.env) : process.env,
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
