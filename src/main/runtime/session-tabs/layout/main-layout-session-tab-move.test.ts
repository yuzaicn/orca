import { describe, expect, it, vi } from 'vitest'
import { BotItemsStore } from '../../../bots/bot-items-store'
import { drainContextBindingHooksForSession } from '../../../bots/bot-item-context-hooks'
import { OrcaRuntimeWithMainLayoutTabMoves } from './main-layout-session-tab-move'
import { agentSessionRowId } from '../../../../shared/workspace-layout/old-client/old-client-session-row-ids'
import type { WorkspaceLayout } from '../../../../shared/workspace-layout/workspace-layout-model'
import type { RuntimeMobileSessionTabsSnapshot } from '../../../../shared/remote-runtime/session-graph/runtime-session-contracts'
import type {
  BotItemContextBindingFilter,
  BotItemContextBindingInput
} from '../../../../shared/bots/bot-item-context-bindings'

vi.mock('../../../../shared/workspace-layout/layout-owner-switch', () => ({
  ORCA_LAYOUT_OWNER_IS_MAIN: true
}))
vi.mock('../../terminal/surface/main-terminal-surfaces', () => ({
  startedMainTerminalSurfaces: () => ({ ownsWorkspace: () => true })
}))

const BOT = { kind: 'bot' as const, botId: 'bot-1', chatId: 'sess-move' }

function makeWorkspace(): WorkspaceLayout {
  return {
    worktreeId: 'ws-1',
    tabs: [
      {
        id: 'tab-chat-1',
        kind: 'agent-session',
        entityId: 'sess-move',
        createdAt: 1000,
        customTitle: null,
        color: null,
        agentSessionAgent: 'claude'
      },
      {
        id: 'tab-chat-2',
        kind: 'agent-session',
        entityId: 'sess-other',
        createdAt: 1000,
        customTitle: null,
        color: null,
        agentSessionAgent: 'codex'
      }
    ],
    groups: [
      { id: 'grp-1', tabOrder: ['tab-chat-1', 'tab-chat-2'] },
      { id: 'grp-2', tabOrder: [] }
    ]
  }
}

function makeSnapshot(workspace: WorkspaceLayout): RuntimeMobileSessionTabsSnapshot {
  const row1 = agentSessionRowId('sess-move', 'tab-chat-1')
  const row2 = agentSessionRowId('sess-other', 'tab-chat-2')
  return {
    worktree: workspace.worktreeId,
    publicationEpoch: 'epoch-1',
    snapshotVersion: 1,
    activeGroupId: 'grp-1',
    activeTabId: row1,
    activeTabType: 'agent-session',
    tabGroups: [
      { id: 'grp-1', activeTabId: row1, tabOrder: [row1, row2] },
      { id: 'grp-2', activeTabId: null, tabOrder: [] }
    ],
    tabs: [
      {
        type: 'agent-session',
        id: row1,
        title: 'Claude',
        sessionId: 'sess-move',
        agent: 'claude',
        isActive: true
      },
      {
        type: 'agent-session',
        id: row2,
        title: 'Codex',
        sessionId: 'sess-other',
        agent: 'codex',
        isActive: false
      }
    ]
  }
}

function makeFakeRuntime(store: BotItemsStore, workspace: WorkspaceLayout) {
  const remote = {
    listContextBindings: vi.fn(async (filter?: BotItemContextBindingFilter) =>
      store.listContextBindings(filter)
    ),
    switchCurrentContextBinding: vi.fn(async (input: Omit<BotItemContextBindingInput, 'role'>) =>
      store.switchCurrentContextBinding(input)
    )
  }
  const snapshots = new Map<string, RuntimeMobileSessionTabsSnapshot>()
  const snapshot = makeSnapshot(workspace)
  snapshots.set(workspace.worktreeId, snapshot)
  return {
    remote,
    snapshot,
    runtime: {
      botItems: { store: () => remote },
      mobileSessionTabsByWorktree: snapshots,
      mainLayoutWorkspace: () => workspace,
      toMobileSessionTabsResult: (s: RuntimeMobileSessionTabsSnapshot) => ({
        worktree: s.worktree,
        tabs: s.tabs,
        tabGroups: s.tabGroups,
        activeGroupId: s.activeGroupId,
        activeTabId: s.activeTabId,
        activeTabType: s.activeTabType
      }),
      applyLayoutCommand: vi.fn(async (command: { type: string }) =>
        command.type === 'splitGroup'
          ? { ok: true, result: { groupId: 'grp-split-new' } }
          : { ok: true, result: {} }
      ),
      storeMobileSessionSnapshot: vi.fn((_w: string, s: RuntimeMobileSessionTabsSnapshot) => s),
      emitMobileSessionTabsSnapshot: vi.fn(),
      selectSplitTab: vi.fn()
    }
  }
}

describe('moveTabInMainLayout context binding migration (moveTab & splitGroup)', () => {
  it('switches current context binding on moveTab while preserving origin binding', async () => {
    const store = BotItemsStore.open(':memory:')
    const row1 = agentSessionRowId('sess-move', 'tab-chat-1')
    const { uid } = store.add(
      {
        ownerBotId: 'bot-1',
        chatId: 'sess-move',
        source: { kind: 'home', title: null },
        title: 'MoveTab item',
        status: 'working',
        links: [],
        initialBinding: { sessionId: 'sess-move', tabId: row1, tabKind: 'chat' }
      },
      BOT,
      1000
    )

    const workspace = makeWorkspace()
    const { runtime, snapshot, remote } = makeFakeRuntime(store, workspace)

    const res = await (
      OrcaRuntimeWithMainLayoutTabMoves.prototype as unknown as {
        moveTabInMainLayout: (
          w: string,
          s: RuntimeMobileSessionTabsSnapshot,
          m: { kind: 'move-to-group'; tabId: string; targetGroupId: string; index?: number }
        ) => Promise<{ moved: true } | null>
      }
    ).moveTabInMainLayout.call(runtime, 'ws-1', snapshot, {
      kind: 'move-to-group',
      tabId: row1,
      targetGroupId: 'grp-2',
      index: 0
    })
    await drainContextBindingHooksForSession('sess-move')

    expect(res).toEqual({ moved: true })
    expect(remote.switchCurrentContextBinding).toHaveBeenCalledWith(
      expect.objectContaining({
        itemUid: uid,
        sessionId: 'sess-move',
        tabId: 'tab-chat-1'
      })
    )
    const origin = store.listContextBindings({ itemUid: uid, role: 'origin' })
    expect(origin).toHaveLength(1)
    expect(origin[0]).toMatchObject({ tabId: row1, state: 'active' })
    const activeCurrent = store.listContextBindings({
      itemUid: uid,
      role: 'current',
      state: 'active'
    })
    expect(activeCurrent).toHaveLength(1)
    expect(activeCurrent[0]?.tabId).toBe('tab-chat-1')
    store.dispose()
  })

  it('switches current context binding on splitGroup while preserving origin binding', async () => {
    const store = BotItemsStore.open(':memory:')
    const row1 = agentSessionRowId('sess-move', 'tab-chat-1')
    const { uid } = store.add(
      {
        ownerBotId: 'bot-1',
        chatId: 'sess-move',
        source: { kind: 'home', title: null },
        title: 'SplitGroup item',
        status: 'working',
        links: [],
        initialBinding: { sessionId: 'sess-move', tabId: row1, tabKind: 'chat' }
      },
      BOT,
      1000
    )

    const workspace = makeWorkspace()
    const { runtime, snapshot, remote } = makeFakeRuntime(store, workspace)

    const res = await (
      OrcaRuntimeWithMainLayoutTabMoves.prototype as unknown as {
        moveTabInMainLayout: (
          w: string,
          s: RuntimeMobileSessionTabsSnapshot,
          m: {
            kind: 'split'
            tabId: string
            targetGroupId: string
            splitDirection: 'right'
          }
        ) => Promise<{ moved: true } | null>
      }
    ).moveTabInMainLayout.call(runtime, 'ws-1', snapshot, {
      kind: 'split',
      tabId: row1,
      targetGroupId: 'grp-1',
      splitDirection: 'right'
    })
    await drainContextBindingHooksForSession('sess-move')

    expect(res).toEqual({ moved: true })
    expect(remote.switchCurrentContextBinding).toHaveBeenCalledWith(
      expect.objectContaining({
        itemUid: uid,
        sessionId: 'sess-move',
        tabId: 'tab-chat-1'
      })
    )
    const origin = store.listContextBindings({ itemUid: uid, role: 'origin' })
    expect(origin).toHaveLength(1)
    expect(origin[0]).toMatchObject({ tabId: row1, state: 'active' })
    const activeCurrent = store.listContextBindings({
      itemUid: uid,
      role: 'current',
      state: 'active'
    })
    expect(activeCurrent).toHaveLength(1)
    expect(activeCurrent[0]?.tabId).toBe('tab-chat-1')
    store.dispose()
  })
})
