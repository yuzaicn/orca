import type { CnbIssueAuthor, CnbIssueLabel, RawCnbIssue } from '../issues/cnb-issue-queries'
import type { RawCnbMR } from '../merge-requests/cnb-mr-queries'

export type CnbWorkItem = {
  number: number
  title: string
  state: string
  url: string
  labels: string[]
  updatedAt?: string
  description?: string
  author?: string | null
  authorAvatarUrl?: string | null
}

export function mapCnbIssueToWorkItem(
  raw: RawCnbIssue,
  repoPath: string,
  host?: string | null
): CnbWorkItem {
  return {
    number: Number(raw.number) || Number(raw.id) || 0,
    title: raw.title ?? 'Untitled',
    state: raw.state ?? 'unknown',
    url: buildWebUrl(raw, repoPath, host),
    labels: extractLabels(raw.labels),
    updatedAt: raw.updated_at,
    description: raw.body,
    author: extractAuthor(raw.author),
    authorAvatarUrl: extractAuthorAvatar(raw.author)
  }
}

export function mapCnbMRToWorkItem(
  raw: RawCnbMR,
  repoPath: string,
  host?: string | null
): CnbWorkItem {
  const num = Number(raw.number) || Number(raw.id) || 0
  const effectiveHost = host || 'cnb.cool'
  const url =
    raw.web_url && typeof raw.web_url === 'string'
      ? raw.web_url
      : `https://${effectiveHost}/${repoPath}/-/pulls/${num}`
  return {
    number: num,
    title: raw.title ?? 'Untitled',
    state: raw.state ?? 'unknown',
    url,
    labels: extractLabels(raw.labels as (CnbIssueLabel | string)[] | undefined),
    updatedAt: raw.updated_at,
    description: raw.body,
    author: extractAuthor(raw.author as CnbIssueAuthor | string | undefined),
    authorAvatarUrl: extractAuthorAvatar(raw.author as CnbIssueAuthor | string | undefined)
  }
}

function buildWebUrl(raw: RawCnbIssue, repoPath: string, host?: string | null): string {
  if (raw.web_url && typeof raw.web_url === 'string') {
    return raw.web_url
  }
  const effectiveHost = host || 'cnb.cool'
  const number = raw.number ?? raw.id ?? 'unknown'
  return `https://${effectiveHost}/${repoPath}/-/issues/${number}`
}

function extractLabels(labels?: (CnbIssueLabel | string)[]): string[] {
  if (!Array.isArray(labels)) {
    return []
  }
  return labels
    .map((label) => (typeof label === 'string' ? label : label.name))
    .filter((name): name is string => typeof name === 'string' && name.trim() !== '')
}

function extractAuthor(author?: CnbIssueAuthor | string): string | null {
  if (!author) {
    return null
  }
  if (typeof author === 'string') {
    return author
  }
  return author.username ?? author.name ?? author.nickname ?? null
}

function extractAuthorAvatar(author?: CnbIssueAuthor | string): string | null {
  if (!author || typeof author === 'string') {
    return null
  }
  return author.avatar_url ?? null
}
