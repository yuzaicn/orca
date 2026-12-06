import { ipcMain } from 'electron'
import type { IpcHandleRegistrar } from '../lazy-ipc-handle-group'
import { registerCnbIssueHandlers } from './cnb-issue-handlers'
import { registerCnbMergeRequestQueryHandlers } from './cnb-merge-request-query-handlers'
import { registerCnbTokenHandlers } from './cnb-token-handlers'

export function registerCnbHandlers(ipc: IpcHandleRegistrar = ipcMain): void {
  registerCnbIssueHandlers(ipc)
  registerCnbMergeRequestQueryHandlers(ipc)
  registerCnbTokenHandlers(ipc)
}
