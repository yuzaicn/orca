import { useEffect, useRef } from 'react'
import type { Dispatch, SetStateAction } from 'react'
import { translate } from '@/i18n/i18n'
import { readIpcErrorDetail } from '@/runtime/errors/ipc-error'
import { mapSettledWithConcurrency } from '../../../../../shared/concurrency/map-with-concurrency'
import type { CnbWorkItem } from '../../../../../main/cnb/work-items/work-item-queries'

export const CNB_TASK_FETCH_CONCURRENCY = 4
const CNB_PER_PAGE = 50

type CnbRepoRef = { path: string; id: string }

type RawCnbItem = {
  number?: number
  id?: number | string
  title?: string
  state?: string
  body?: string
  author?: string | { username?: string; name?: string; nickname?: string }
  labels?: (string | { name?: string })[]
  updated_at?: string
  web_url?: string
}

type CnbLoadingInput = {
  selectedRepos: readonly CnbRepoRef[]
  cnbFilter: 'opened' | 'closed' | 'all'
  cnbRefreshNonce: number
  cnbListQueryKey: string | null
  setCnbItems: Dispatch<SetStateAction<CnbWorkItem[]>>
  setCnbLoading: Dispatch<SetStateAction<boolean>>
  setCnbError: Dispatch<SetStateAction<string | null>>
  setCnbListQueryKey: Dispatch<SetStateAction<string | null>>
}

export function cnbListQueryKey(filter: string, reposKey: string): string {
  return JSON.stringify([filter, reposKey])
}

function extractAuthor(author: RawCnbItem['author']): string | null {
  if (!author) {
    return null
  }
  return typeof author === 'string'
    ? author
    : (author.username ?? author.name ?? author.nickname ?? null)
}

function extractLabels(labels: RawCnbItem['labels']): string[] {
  if (!Array.isArray(labels)) {
    return []
  }
  return labels
    .map((label) => (typeof label === 'string' ? label : label.name))
    .filter((name): name is string => typeof name === 'string' && name.trim() !== '')
}

function mapRawItem(raw: RawCnbItem, fallbackUrl: string): CnbWorkItem {
  return {
    number: raw.number ?? 0,
    title: raw.title ?? 'Untitled',
    state: raw.state ?? 'unknown',
    url: typeof raw.web_url === 'string' ? raw.web_url : fallbackUrl,
    labels: extractLabels(raw.labels),
    updatedAt: raw.updated_at,
    description: raw.body,
    author: extractAuthor(raw.author)
  }
}

export function useCnbLoading(model: CnbLoadingInput): void {
  const {
    selectedRepos,
    cnbFilter,
    cnbRefreshNonce,
    cnbListQueryKey: currentQueryKey,
    setCnbItems,
    setCnbLoading,
    setCnbError,
    setCnbListQueryKey
  } = model

  const appliedRef = useRef<string | null>(null)

  useEffect(() => {
    if (selectedRepos.length === 0) {
      setCnbItems([])
      setCnbLoading(false)
      setCnbError(null)
      return
    }

    const reposKey = selectedRepos.map((repo) => repo.id).join(',')
    const nextQueryKey = cnbListQueryKey(cnbFilter, reposKey)
    const appliedToken = `${nextQueryKey}\u0000${cnbRefreshNonce}`
    // Why: results persist in provider state across unmounts (source switching); only refetch when
    // the filter/repos key or the explicit refresh nonce actually changed.
    if (appliedRef.current === appliedToken) {
      return
    }
    if (appliedRef.current === null && nextQueryKey === currentQueryKey) {
      appliedRef.current = appliedToken
      return
    }
    appliedRef.current = appliedToken
    setCnbListQueryKey(nextQueryKey)
    setCnbLoading(true)
    setCnbError(null)

    let cancelled = false
    mapSettledWithConcurrency(selectedRepos, CNB_TASK_FETCH_CONCURRENCY, async (repo) => {
      const [issueResult, mrResult] = await Promise.all([
        window.api.cnb.listIssues({
          repoPath: repo.path,
          state: cnbFilter,
          perPage: CNB_PER_PAGE
        }),
        window.api.cnb.listMergeRequests({
          repoPath: repo.path,
          state: cnbFilter,
          perPage: CNB_PER_PAGE
        })
      ])
      const issueItems: RawCnbItem[] = issueResult?.items ?? []
      const mrItems: RawCnbItem[] = mrResult?.items ?? []
      const fallbackBase = `https://cnb.cool/${repo.path}`
      return [
        ...issueItems.map((raw) => mapRawItem(raw, `${fallbackBase}/-/issues/${raw.number ?? 0}`)),
        ...mrItems.map((raw) => mapRawItem(raw, `${fallbackBase}/-/pulls/${raw.number ?? 0}`))
      ]
    })
      .then((results) => {
        if (cancelled) {
          return
        }
        const items: CnbWorkItem[] = []
        const errors: string[] = []
        for (const result of results) {
          if (result.status === 'fulfilled') {
            items.push(...result.value)
          } else {
            errors.push(readIpcErrorDetail(result.reason) ?? String(result.reason))
          }
        }
        setCnbItems(items)
        // Why: one failing repo must not blank the others; surface the first failure beside the rows that loaded.
        setCnbError(
          errors.length > 0
            ? translate(
                'auto.components.TaskPage.cnb.fetchError',
                'Failed to load CNB items: {detail}',
                { detail: errors[0] }
              )
            : null
        )
        setCnbLoading(false)
      })
      .catch((error: unknown) => {
        if (cancelled) {
          return
        }
        const detail = readIpcErrorDetail(error) ?? String(error)
        setCnbError(
          translate(
            'auto.components.TaskPage.cnb.fetchError',
            'Failed to load CNB items: {detail}',
            { detail }
          )
        )
        setCnbLoading(false)
      })

    return () => {
      cancelled = true
    }
  }, [
    selectedRepos,
    cnbFilter,
    cnbRefreshNonce,
    currentQueryKey,
    setCnbItems,
    setCnbLoading,
    setCnbError,
    setCnbListQueryKey
  ])
}
