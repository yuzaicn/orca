import { ipcMain } from 'electron'
import type { IpcHandleRegistrar } from '../lazy-ipc-handle-group'
import { listIssues } from '../../cnb/issues/cnb-issue-queries'
import { mapCnbIssueToWorkItem } from '../../cnb/work-items/work-item-queries'
import type { IssueSourcePreference } from '../../../shared/repository/repo-types'
import type { TaskSourceContext } from '../../../shared/work-items/task-source-context'
import { readCnbToken } from '../../cnb/cnb-token-store'

export function registerCnbIssueHandlers(ipc: IpcHandleRegistrar = ipcMain): void {
  ipc.handle(
    'cnb:list-issues',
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
      const result = await listIssues(
        args.repoPath,
        args.perPage ?? 20,
        args.preference ?? undefined,
        args.state ?? 'opened',
        undefined,
        args.connectionId ?? undefined,
        {},
        args.page ?? 1,
        token
      )
      const projectPath = result.source?.repoPath ?? args.repoPath
      return {
        ...result,
        items: result.items.map((raw) =>
          mapCnbIssueToWorkItem(raw, projectPath, result.source?.host)
        )
      }
    }
  )
}
