import type { ClassifiedError } from '../../../shared/errors/classified-error'
import type { IssueSourcePreference } from '../../../shared/repository/repo-types'
import { cnbExecFileAsync } from '../cnb-exec-file'
import { classifyCnbError } from '../cnb-error-classification'
import { acquire, release } from '../cnb-request-admission'
import { parseCnbJsonList } from '../cnb-response-mapping'
import { resolveIssueSource, type CnbIssueSourceOptions } from './cnb-issue-source-resolution'

export type IssueListState = 'opened' | 'closed' | 'all'

export type CnbIssueAuthor = {
  username?: string
  name?: string
  nickname?: string
  avatar_url?: string
}

export type CnbIssueLabel = {
  name?: string
  color?: string
}

/** Wire shape of a row from `cnb issues list-issues`; Task 4 maps it to a work item. */
export type RawCnbIssue = {
  id?: number | string
  number?: number
  title?: string
  state?: string
  body?: string
  author?: CnbIssueAuthor | string
  assignees?: (CnbIssueAuthor | string)[]
  labels?: (CnbIssueLabel | string)[]
  created_at?: string
  updated_at?: string
  web_url?: string
}

export type CnbIssueInfo = RawCnbIssue

export type CnbIssueListResult = {
  items: CnbIssueInfo[]
  totalPages: number
  error?: ClassifiedError
}

export const CNB_PAGE_SIZE_MIN = 10
export const CNB_PAGE_SIZE_MAX = 100

export function clampCnbPageSize(limit: number): number {
  const normalized = Number.isFinite(limit) ? Math.trunc(limit) : CNB_PAGE_SIZE_MIN
  return Math.max(CNB_PAGE_SIZE_MIN, Math.min(CNB_PAGE_SIZE_MAX, normalized))
}

// The CLI sends no pagination header, so a full page is the only hint of a next one.
export function inferCnbTotalPages(page: number, perPage: number, received: number): number {
  return received < perPage ? page : page + 1
}

export async function listIssues(
  repoPath: string,
  limit = 20,
  preference?: IssueSourcePreference,
  state: IssueListState = 'opened',
  assignee?: string,
  connectionId?: string | null,
  localGitOptions: CnbIssueSourceOptions = {},
  page = 1
): Promise<CnbIssueListResult> {
  try {
    await acquire()
    const source = await resolveIssueSource(repoPath, preference, connectionId, localGitOptions)
    const perPage = clampCnbPageSize(limit)
    const { stdout } = await cnbExecFileAsync([
      'issues',
      'list-issues',
      '--repo',
      source.repoPath,
      '--state',
      state,
      '--page',
      String(page),
      '--page-size',
      String(perPage),
      ...(assignee === '@me' ? ['--assignees', 'me'] : []),
      ...(source.host ? ['--host', source.host] : []),
      '-v'
    ])
    const items = parseCnbJsonList<RawCnbIssue>(stdout)
    return { items, totalPages: inferCnbTotalPages(page, perPage, items.length) }
  } catch (err) {
    return { items: [], totalPages: page, error: classifyCnbError(err) }
  } finally {
    release()
  }
}
