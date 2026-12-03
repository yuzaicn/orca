import { gitExecFileAsync } from '../../git/command-runner/git-exec-file'
import { listCachedRemoteNames } from '../../git/remotes/remote-name-listing'
import type { LocalGitExecOptions } from '../../gitlab/projects/gitlab-known-host-probe'
import type { IssueSourcePreference } from '../../../shared/repository/repo-types'

export const DEFAULT_CNB_HOST = 'cnb.cool'
const REMOTE_URL_TIMEOUT_MS = 10_000

export type CnbIssueSourceOptions = LocalGitExecOptions & { host?: string }

export type CnbIssueSource = {
  repoPath: string
  /** Omitted for the default cnb.cool endpoint. */
  host?: string
}

function trimSlashes(value: string): string {
  return value.replace(/^\/+|\/+$/g, '')
}

function isSafeRepoSegment(segment: string): boolean {
  return segment !== '' && segment !== '.' && segment !== '..' && !/[\s\\]/.test(segment)
}

/** Accepts https/ssh/scp remote URLs and bare "group/repo" project paths. */
export function parseCnbRemoteRepoPath(raw: string): string | null {
  const trimmed = raw.trim()
  if (!trimmed) {
    return null
  }
  let pathPart = trimmed
  const scpMatch = /^[^@/\s]+@[^:/\s]+:(.+)$/.exec(trimmed)
  if (scpMatch) {
    pathPart = scpMatch[1] ?? ''
  } else if (/^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed)) {
    try {
      pathPart = new URL(trimmed).pathname
    } catch {
      return null
    }
  }
  const repoPath = trimSlashes(trimSlashes(pathPart).replace(/\.git$/i, ''))
  const segments = repoPath.split('/')
  if (segments.length < 2 || !segments.every(isSafeRepoSegment)) {
    return null
  }
  return repoPath
}

export function resolveCnbRemoteHost(raw: string): string | undefined {
  const trimmed = raw.trim()
  const scpMatch = /^[^@/\s]+@([^:/\s]+):/.exec(trimmed)
  if (scpMatch) {
    return scpMatch[1]?.toLowerCase()
  }
  try {
    return new URL(trimmed).host.toLowerCase() || undefined
  } catch {
    return undefined
  }
}

export function normalizeCnbHost(value: string | undefined): string | undefined {
  const trimmed = value?.trim()
  if (!trimmed) {
    return undefined
  }
  try {
    const url = new URL(trimmed.includes('://') ? trimmed : `https://${trimmed}`)
    return url.host.toLowerCase() || undefined
  } catch {
    return undefined
  }
}

function omitDefaultHost(host: string | undefined): string | undefined {
  return !host || host === DEFAULT_CNB_HOST ? undefined : host
}

function remoteCandidates(
  preference: IssueSourcePreference | undefined,
  others: string[]
): string[] {
  const ordered = preference === 'origin' ? ['origin', 'upstream'] : ['upstream', 'origin']
  const seen = new Set<string>()
  return [...ordered, ...others].filter((remote) => {
    const key = remote.trim()
    if (!key || seen.has(key)) {
      return false
    }
    seen.add(key)
    return true
  })
}

async function readRemoteUrl(
  repoPath: string,
  remote: string,
  localGitOptions: LocalGitExecOptions
): Promise<string | null> {
  try {
    const { stdout } = await gitExecFileAsync(['remote', 'get-url', remote], {
      cwd: repoPath,
      wslDistro: localGitOptions.wslDistro,
      admissionTier: localGitOptions.admissionTier,
      timeout: REMOTE_URL_TIMEOUT_MS
    })
    return stdout.trim() || null
  } catch {
    return null
  }
}

export async function resolveIssueSource(
  repoPath: string,
  preference?: IssueSourcePreference,
  connectionId?: string | null,
  localGitOptions: CnbIssueSourceOptions = {}
): Promise<CnbIssueSource> {
  const others = (await listCachedRemoteNames(repoPath, connectionId, localGitOptions)) ?? []
  const candidates = remoteCandidates(
    preference,
    others.filter((name) => name !== 'origin' && name !== 'upstream')
  )
  const hostOverride =
    normalizeCnbHost(localGitOptions.host) ?? normalizeCnbHost(process.env.CNB_API_ENDPOINT)

  for (const remote of candidates) {
    const url = await readRemoteUrl(repoPath, remote, localGitOptions)
    if (!url) {
      continue
    }
    const projectPath = parseCnbRemoteRepoPath(url)
    if (!projectPath) {
      continue
    }
    const host = omitDefaultHost(hostOverride ?? resolveCnbRemoteHost(url))
    return host ? { repoPath: projectPath, host } : { repoPath: projectPath }
  }
  throw new Error('No CNB repository remote found. Add a git remote that points at a CNB project.')
}
