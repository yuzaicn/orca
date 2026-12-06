import type { AppState } from '@/store/types'
import type { Repo } from '../../../../../../shared/repository/repo-types'
import {
  getRepoExecutionHostId,
  parseExecutionHostId
} from '../../../../../../shared/execution-host/execution-host'
import { selectWslHostAwaitingUserConnect } from '@/runtime/hosts/wsl/wsl-host-awaiting-user-connect'

/**
 * A project on a saved WSL host that wasn't dialed while the setting is off: off means no connect at
 * launch, so its header would otherwise sit empty with no explanation.
 */
export function selectRepoOnTurnedOffWslHost(
  state: Pick<AppState, 'settings' | 'runtimeEnvironments' | 'wslHostStatuses'>,
  repo: Pick<Repo, 'executionHostId' | 'connectionId'>
): boolean {
  const host = parseExecutionHostId(getRepoExecutionHostId(repo))
  return host?.kind === 'runtime' && selectWslHostAwaitingUserConnect(state, host.environmentId)
}
