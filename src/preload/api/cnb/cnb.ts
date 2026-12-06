import { ipcRenderer } from 'electron'
import type { TaskSourceContext } from '../../../shared/work-items/task-source-context'

export type CnbRepoSelectorArgs = {
  repoPath: string
  repoId?: string | null
  sourceContext?: TaskSourceContext | null
}

export type CnbConfigureTokenResult = {
  ok: boolean
  cleared: boolean
}

export type CnbConnectionTestResult = {
  authenticated: boolean
  username?: string
  error?: {
    type: string
    message: string
    code?: string
    detail?: string
  }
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
  ) => ipcRenderer.invoke('cnb:list-merge-requests', args),

  configureToken: (args: { token?: string | null }): Promise<CnbConfigureTokenResult> =>
    ipcRenderer.invoke('cnb:configure-token', args),

  testConnection: (): Promise<CnbConnectionTestResult> => ipcRenderer.invoke('cnb:test-connection')
}

export type CnbApi = typeof cnbApi
