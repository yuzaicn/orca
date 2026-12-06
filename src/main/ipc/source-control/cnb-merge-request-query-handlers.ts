import { ipcMain } from 'electron'
import type { IpcHandleRegistrar } from '../lazy-ipc-handle-group'
import { listMergeRequests } from '../../cnb/merge-requests/cnb-mr-queries'
import { mapCnbMRToWorkItem } from '../../cnb/work-items/work-item-queries'
import type { IssueSourcePreference } from '../../../shared/repository/repo-types'
import type { TaskSourceContext } from '../../../shared/work-items/task-source-context'
import { readCnbToken } from '../../cnb/cnb-token-store'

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
      const tokenResult = await readCnbToken()
      const token = tokenResult.status === 'found' ? tokenResult.token : undefined
      const result = await listMergeRequests(
        args.repoPath,
        args.state ?? 'opened',
        args.page ?? 1,
        args.perPage ?? 20,
        args.preference ?? undefined,
        args.query ?? undefined,
        args.connectionId ?? undefined,
        {},
        token
      )
      const projectPath = result.source?.repoPath ?? args.repoPath
      return {
        ...result,
        items: result.items.map((raw) => mapCnbMRToWorkItem(raw, projectPath, result.source?.host))
      }
    }
  )
}
