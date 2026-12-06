import { registerLazyIpcHandleGroup } from '../lazy-ipc-handle-group'

const CNB_IPC_CHANNELS = [
  'cnb:list-issues',
  'cnb:list-merge-requests',
  'cnb:configure-token',
  'cnb:test-connection'
] as const

export function registerLazyCnbHandlers(): void {
  registerLazyIpcHandleGroup(CNB_IPC_CHANNELS, async (ipc) => {
    const { registerCnbHandlers } = await import('./cnb')
    registerCnbHandlers(ipc)
  })
}
