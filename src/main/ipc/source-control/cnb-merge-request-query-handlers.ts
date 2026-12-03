import { ipcMain } from 'electron'
import type { IpcHandleRegistrar } from '../lazy-ipc-handle-group'
import { listMergeRequests } from '../../cnb/merge-requests/cnb-mr-queries'
import type { IssueSourcePreference } from '../../../shared/repository/repo-types'
import type { TaskSourceContext } from '../../../shared/work-items/task-source-context'

export function registerCnbMergeRequestQueryHandlers(ipc: IpcHandleRegistrar = ipcMain): void {
  ipc.handle(
    'cnb:list-merge-requests',
    async (
      _event,
      args: {
        repoPath: string
        state?: 'opened' | 'closed' | 'all'
        page?: number
        perPage?: number
        preference?: IssueSourcePreference | null
        query?: string | null
        connectionId?: string | null
        sourceContext?: TaskSourceContext | null
      }
    ) => {
      return listMergeRequests(
        args.repoPath,
        args.state ?? 'opened',
        args.page ?? 1,
        args.perPage ?? 20,
        args.preference ?? undefined,
        args.query ?? undefined,
        args.connectionId ?? undefined,
        {}
      )
    }
  )
}
