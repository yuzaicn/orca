import { describe, expect, it, vi } from 'vitest'
import { BotItemsStore } from './bot-items-store'
import { BotItemWorkerLinks } from './bot-item-worker-links'
import type { BotItemsRemote } from './bot-items-ops'
import type { OrchestrationDb } from '../runtime/orchestration/db/orchestration-db'

const BOT = { kind: 'bot' as const, botId: 'bot-1', chatId: 'sess-1' }

describe('item_context_bindings lifecycle hooks (create, close, reopen)', () => {
  it('dual-writes items.chat_id and origin + current active bindings on add with initialBinding', () => {
    const store = BotItemsStore.open(':memory:')
    const { uid } = store.add(
      {
        ownerBotId: 'bot-1',
        chatId: 'bot-group-member-1',
        source: { kind: 'chat', title: 'Eng' },
        title: 'Build bindings',
        status: 'planned',
        links: [],
        initialBinding: {
          groupId: 'grp-1',
          sessionId: 'bot-group-member-1',
          tabId: 'tab-1',
          tabKind: 'group_room'
        }
      },
      BOT,
      1000
    )

    expect(store.get(uid)?.chatId).toBe('bot-group-member-1')
    const bindings = store.listContextBindings({ itemUid: uid })
    expect(bindings).toHaveLength(2)
    expect(bindings.map((b) => b.role).sort()).toEqual(['current', 'origin'])
    for (const binding of bindings) {
      expect(binding).toMatchObject({
        itemUid: uid,
        groupId: 'grp-1',
        botId: 'bot-1',
        sessionId: 'bot-group-member-1',
        tabId: 'tab-1',
        tabKind: 'group_room',
        state: 'active',
        createdAt: 1000,
        updatedAt: 1000,
        detachedAt: null,
        closedAt: null
      })
    }
    store.dispose()
  })

  it('writes default origin + current bindings when initialBinding is omitted', () => {
    const store = BotItemsStore.open(':memory:')
    const { uid } = store.add(
      {
        ownerBotId: 'bot-1',
        chatId: 'sess-direct',
        source: { kind: 'home', title: null },
        title: 'Direct task',
        status: 'planned',
        links: []
      },
      BOT,
      1000
    )

    const bindings = store.listContextBindings({ itemUid: uid })
    expect(bindings).toHaveLength(2)
    expect(bindings.map((b) => b.role).sort()).toEqual(['current', 'origin'])
    expect(bindings[0]).toMatchObject({
      groupId: null,
      botId: 'bot-1',
      sessionId: 'sess-direct',
      tabId: null,
      tabKind: 'chat',
      state: 'active'
    })
    store.dispose()
  })

  it('atomically cascades all non-closed bindings to closed on done and canceled', () => {
    const store = BotItemsStore.open(':memory:')
    const doneUid = store.add(
      {
        ownerBotId: 'bot-1',
        chatId: 'sess-1',
        source: { kind: 'home', title: null },
        title: 'Finish me',
        status: 'working',
        links: [],
        initialBinding: { sessionId: 'sess-1', tabId: 'tab-1', tabKind: 'chat' }
      },
      BOT,
      1000
    ).uid
    store.upsertContextBinding(
      {
        itemUid: doneUid,
        role: 'execution',
        botId: 'bot-1',
        sessionId: 'worker-1',
        tabKind: 'worker'
      },
      1100
    )
    store.detachContextBindings({ tabId: 'tab-1' }, 1200)

    store.close(doneUid, 'done', 'shipped', BOT, undefined, 1500)
    const doneBindings = store.listContextBindings({ itemUid: doneUid })
    expect(doneBindings).toHaveLength(3)
    expect(doneBindings.every((b) => b.state === 'closed' && b.closedAt === 1500)).toBe(true)

    // Canceled via set() also cascades
    const cancelUid = store.add(
      {
        ownerBotId: 'bot-1',
        chatId: 'sess-2',
        source: { kind: 'home', title: null },
        title: 'Cancel me',
        status: 'planned',
        links: []
      },
      BOT,
      2000
    ).uid
    store.set(cancelUid, { status: 'canceled', reason: 'duplicate' }, BOT, 2500)
    const cancelBindings = store.listContextBindings({ itemUid: cancelUid })
    expect(cancelBindings.every((b) => b.state === 'closed' && b.closedAt === 2500)).toBe(true)

    // Reopening a closed item does not silently revive closed bindings
    store.set(doneUid, { status: 'working' }, BOT, 3000)
    expect(store.listContextBindings({ itemUid: doneUid }).every((b) => b.state === 'closed')).toBe(
      true
    )
    store.dispose()
  })

  it('records active execution binding when linkStartedWorker receives execution sessionId and preserves item_links', () => {
    const store = BotItemsStore.open(':memory:')
    const { uid } = store.add(
      {
        ownerBotId: 'bot-1',
        chatId: 'sess-1',
        source: { kind: 'home', title: null },
        title: 'Worker task',
        status: 'planned',
        links: []
      },
      BOT,
      1000
    )

    const eventId = store.linkStartedWorker(
      uid,
      'ctx_123',
      { botId: 'bot-1', chatId: 'sess-1' },
      2000,
      { sessionId: 'worker-sess-1', tabId: 'worker-tab-1', tabKind: 'worker' }
    )
    expect(eventId).not.toBeNull()
    expect(store.links(uid)).toEqual(
      expect.arrayContaining([expect.objectContaining({ kind: 'dispatch', ref: 'ctx_123' })])
    )
    const execBindings = store
      .listContextBindings({ itemUid: uid })
      .filter((b) => b.role === 'execution')
    expect(execBindings).toHaveLength(1)
    expect(execBindings[0]).toMatchObject({
      itemUid: uid,
      role: 'execution',
      botId: 'bot-1',
      sessionId: 'worker-sess-1',
      tabId: 'worker-tab-1',
      tabKind: 'worker',
      state: 'active'
    })
    store.dispose()
  })

  it('idempotently upserts execution binding with origin groupId on duplicate linkStartedWorker without duplicate linked events', () => {
    const store = BotItemsStore.open(':memory:')
    const { uid } = store.add(
      {
        ownerBotId: 'bot-1',
        chatId: 'bot-group-member-1',
        source: { kind: 'chat', title: 'Eng' },
        title: 'Group worker task',
        status: 'planned',
        links: [],
        initialBinding: {
          groupId: 'grp-eng',
          sessionId: 'bot-group-member-1',
          tabId: 'tab-eng-1',
          tabKind: 'group_room'
        }
      },
      { kind: 'bot', botId: 'bot-1', chatId: 'bot-group-member-1' },
      1000
    )

    // First link arrives before assignee session is known: creates dispatch link + linked event, no execution binding yet.
    const firstEventId = store.linkStartedWorker(
      uid,
      'ctx_dup',
      { botId: 'bot-1', chatId: 'bot-group-member-1' },
      1500
    )
    expect(firstEventId).not.toBeNull()
    expect(store.listContextBindings({ itemUid: uid, role: 'execution' })).toHaveLength(0)

    // Second link for the same dispatch supplies execution session: no new linked event or link row,
    // but execution binding is upserted and inherits groupId from origin binding.
    const secondEventId = store.linkStartedWorker(
      uid,
      'ctx_dup',
      { botId: 'bot-1', chatId: 'bot-group-member-1' },
      2000,
      { sessionId: 'worker-sess-dup', tabKind: 'worker' }
    )
    expect(secondEventId).toBeNull()
    expect(store.links(uid).filter((l) => l.kind === 'dispatch')).toHaveLength(1)
    expect(store.events(uid, 0, 50).filter((e) => e.kind === 'linked')).toHaveLength(1)

    const execBindings = store.listContextBindings({ itemUid: uid, role: 'execution' })
    expect(execBindings).toHaveLength(1)
    expect(execBindings[0]).toMatchObject({
      itemUid: uid,
      role: 'execution',
      groupId: 'grp-eng',
      botId: 'bot-1',
      sessionId: 'worker-sess-dup',
      tabKind: 'worker',
      state: 'active'
    })
    store.dispose()
  })

  it('backfills execution binding and groupId on same-lineage duplicate worker dispatch in BotItemWorkerLinks', async () => {
    const store = BotItemsStore.open(':memory:')
    const { uid } = store.add(
      {
        ownerBotId: 'bot-1',
        chatId: 'group-member-sess-1',
        source: { kind: 'chat', title: 'Core' },
        title: 'Lineage worker task',
        status: 'planned',
        links: []
      },
      { kind: 'bot', botId: 'bot-1', chatId: 'group-member-sess-1' },
      1000
    )
    // Link root dispatch first without execution binding
    const rootEventId = store.linkStartedWorker(
      uid,
      'ctx_root',
      { botId: 'bot-1', chatId: 'group-member-sess-1' },
      1200
    )
    expect(rootEventId).not.toBeNull()

    const remote = {
      links: async (id: string) => store.links(id),
      linkStartedWorker: async (...args: Parameters<BotItemsStore['linkStartedWorker']>) =>
        store.linkStartedWorker(...args),
      get: async (id: string) => store.get(id),
      linksTo: async (kind: Parameters<BotItemsStore['linksTo']>[0], refs: readonly string[]) =>
        store.linksTo(kind, refs)
    } as unknown as BotItemsRemote

    const db = {
      getDispatchContextById: (id: string) => {
        if (id === 'ctx_child') {
          return {
            id: 'ctx_child',
            follow_up_of_dispatch_id: 'ctx_root',
            origin_ref: `bot-item:${uid}`,
            assignee_orca_session_id: 'worker-lineage-sess'
          }
        }
        if (id === 'ctx_root') {
          return {
            id: 'ctx_root',
            follow_up_of_dispatch_id: null,
            origin_ref: `bot-item:${uid}`,
            assignee_orca_session_id: null
          }
        }
        return null
      },
      listBotGroups: () => [
        {
          id: 'grp-core',
          members: [{ sessionId: 'group-member-sess-1' }]
        }
      ]
    } as unknown as OrchestrationDb

    const workerLinks = new BotItemWorkerLinks({
      store: () => ({
        remote,
        linkedDispatches: async () => new Set(['ctx_root'])
      }),
      db: () => db,
      starter: () => ({ sessionId: 'group-member-sess-1', chatId: 'group-member-sess-1' }),
      starterBotId: () => 'bot-1',
      linksOf: async () => [],
      sendOwedMail: vi.fn(async () => {}),
      changed: vi.fn(async () => {}),
      warn: vi.fn()
    })

    workerLinks.dispatchChanged('ctx_child')
    await new Promise((resolve) => setTimeout(resolve, 20))

    expect(store.links(uid).filter((l) => l.kind === 'dispatch')).toHaveLength(1)
    expect(store.events(uid, 0, 50).filter((e) => e.kind === 'linked')).toHaveLength(1)
    const execBindings = store.listContextBindings({ itemUid: uid, role: 'execution' })
    expect(execBindings).toHaveLength(1)
    expect(execBindings[0]).toMatchObject({
      itemUid: uid,
      role: 'execution',
      groupId: 'grp-core',
      botId: 'bot-1',
      sessionId: 'worker-lineage-sess',
      tabKind: 'worker',
      state: 'active'
    })
    store.dispose()
  })
})
