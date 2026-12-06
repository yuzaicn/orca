import { ipcMain } from 'electron'
import type { IpcHandleRegistrar } from '../lazy-ipc-handle-group'
import { readCnbToken, writeCnbToken, clearCnbToken } from '../../cnb/cnb-token-store'
import { CnbHttpClient } from '../../cnb/cnb-http-client'
import type { ClassifiedError } from '../../../shared/errors/classified-error'
import { _resetPreflightCache } from '../../preflight/agent-detection'

export type CnbConnectionTestResult = {
  authenticated: boolean
  username?: string
  error?: ClassifiedError
}

export function registerCnbTokenHandlers(ipc: IpcHandleRegistrar = ipcMain): void {
  ipc.handle('cnb:configure-token', async (_event, args: { token?: string | null }) => {
    const token = (args.token ?? '').trim()
    if (!token) {
      await clearCnbToken()
      _resetPreflightCache()
      return { ok: true, cleared: true }
    }
    await writeCnbToken(token)
    _resetPreflightCache()
    return { ok: true, cleared: false }
  })

  ipc.handle('cnb:test-connection', async (): Promise<CnbConnectionTestResult> => {
    const tokenResult = await readCnbToken()
    if (tokenResult.status === 'missing') {
      return {
        authenticated: false,
        error: { type: 'permission_denied', message: 'CNB token not configured' }
      }
    }
    if (tokenResult.status === 'decrypt-failed') {
      return {
        authenticated: false,
        error: { type: 'unknown', message: tokenResult.error }
      }
    }
    const client = new CnbHttpClient({ token: tokenResult.token })
    const { data, error } = await client.get<{ username?: string; name?: string }>('/user')
    if (error) {
      return { authenticated: false, error }
    }
    return { authenticated: true, username: data?.username ?? data?.name }
  })
}
