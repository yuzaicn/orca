import { useEffect, useRef } from 'react'
import type { Dispatch, SetStateAction } from 'react'
import { translate } from '@/i18n/i18n'
import { readIpcErrorDetail } from '@/runtime/errors/ipc-error'
import { mapSettledWithConcurrency } from '../../../../../shared/concurrency/map-with-concurrency'
import type { CnbWorkItem } from '../../../../../main/cnb/work-items/work-item-queries'

export const CNB_TASK_FETCH_CONCURRENCY = 4
const CNB_PER_PAGE = 50

type CnbRepoRef = { path: string; id: string }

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
      // Why: clearing the dedup token too. The same repo reselected later must refetch, not reuse a token whose results were just wiped.
      appliedRef.current = null
      setCnbItems([])
      setCnbListQueryKey(null)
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
      const issueItems: CnbWorkItem[] = issueResult?.items ?? []
      const mrItems: CnbWorkItem[] = mrResult?.items ?? []
      return [...issueItems, ...mrItems]
    })
      .then((results) => {
        if (cancelled) {
          return
        }
        // Why: record only after results land. A run cancelled before this (StrictMode remounts the effect once) must not block the rerun, and the query key must not claim results that never arrived.
        appliedRef.current = appliedToken
        setCnbListQueryKey(nextQueryKey)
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
