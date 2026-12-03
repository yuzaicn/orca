import { ipcRenderer } from 'electron'
import type { TaskSourceContext } from '../../../shared/work-items/task-source-context'

export type CnbRepoSelectorArgs = {
  repoPath: string
  repoId?: string | null
  sourceContext?: TaskSourceContext | null
}

export const cnbApi = {
  listIssues: (
    args: CnbRepoSelectorArgs & {
      state?: 'opened' | 'closed' | 'all'
      page?: number
      perPage?: number
      query?: string | null
      connectionId?: string | null
    }
  ) => ipcRenderer.invoke('cnb:list-issues', args),

  listMergeRequests: (
    args: CnbRepoSelectorArgs & {
      state?: 'opened' | 'closed' | 'all'
      page?: number
      perPage?: number
      query?: string | null
      connectionId?: string | null
    }
  ) => ipcRenderer.invoke('cnb:list-merge-requests', args)
}

export type CnbApi = typeof cnbApi
