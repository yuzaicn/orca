import type { ClassifiedError } from '../../../shared/errors/classified-error'
import type { IssueSourcePreference } from '../../../shared/repository/repo-types'
import { CnbHttpClient } from '../cnb-http-client'
import { acquire, release } from '../cnb-request-admission'
import {
  resolveIssueSource,
  type CnbIssueSource,
  type CnbIssueSourceOptions
} from '../issues/cnb-issue-source-resolution'

export type MRListState = 'opened' | 'closed' | 'all'

export type CnbMRAuthor = {
  username?: string
  name?: string
  nickname?: string
  avatar_url?: string
}

export type CnbMRLabel = {
  name?: string
  color?: string
}

/** Wire shape of a row from `cnb pulls list-pulls`. */
export type RawCnbMR = {
  id?: number | string
  number?: number
  title?: string
  state?: string
  body?: string
  author?: CnbMRAuthor | string
  assignees?: (CnbMRAuthor | string)[]
  labels?: (CnbMRLabel | string)[]
  created_at?: string
  updated_at?: string
  web_url?: string
  source_branch?: string
  target_branch?: string
}

export type CnbMRInfo = RawCnbMR

export type CnbMRListResult = {
  items: CnbMRInfo[]
  totalPages: number
  error?: ClassifiedError
  /** The CNB project the items belong to. Present only when resolution succeeded. */
  source?: CnbIssueSource
}

export const CNB_MR_PAGE_SIZE_MIN = 10
export const CNB_MR_PAGE_SIZE_MAX = 100

export function clampCnbMRPageSize(limit: number): number {
  const normalized = Number.isFinite(limit) ? Math.trunc(limit) : CNB_MR_PAGE_SIZE_MIN
  return Math.max(CNB_MR_PAGE_SIZE_MIN, Math.min(CNB_MR_PAGE_SIZE_MAX, normalized))
}

// The CLI sends no pagination header, so a full page is the only hint of a next one.
export function inferCnbMRTotalPages(page: number, perPage: number, received: number): number {
  return received < perPage ? page : page + 1
}

export async function listMergeRequests(
  repoPath: string,
  state: MRListState = 'opened',
  page = 1,
  perPage = 20,
  preference?: IssueSourcePreference,
  query?: string,
  connectionId?: string | null,
  localGitOptions: CnbIssueSourceOptions = {},
  token?: string
): Promise<CnbMRListResult> {
  // `query` is accepted for parity with issue listing but not forwarded: CNB pulls endpoint has no keyword param.
  void query
  try {
    await acquire()

    if (!token) {
      return {
        items: [],
        totalPages: page,
        error: { type: 'permission_denied', message: 'CNB token not configured' }
      }
    }

    const source = await resolveIssueSource(repoPath, preference, connectionId, localGitOptions)
    const clampedPerPage = clampCnbMRPageSize(perPage)
    const client = new CnbHttpClient({ token })

    const params: Record<string, string | number> = {
      page: String(page),
      page_size: String(clampedPerPage),
      state: state === 'opened' ? 'open' : state
    }

    const { data, error } = await client.get<RawCnbMR[]>(`/${source.repoPath}/-/pulls`, params)

    if (error) {
      return { items: [], totalPages: page, error }
    }

    const items = data ?? []
    return { items, totalPages: inferCnbMRTotalPages(page, clampedPerPage, items.length), source }
  } finally {
    release()
  }
}
