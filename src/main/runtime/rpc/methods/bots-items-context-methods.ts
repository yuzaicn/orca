// `bots.items.listByContext`: reverse-lookup item context bindings and their items by group/bot/session/tab.
import type { BotItemContextBindingFilter } from '../../../../shared/bots/bot-item-context-bindings'
import { BotItemsListByContext } from '../../../../shared/rpc-contract/bots-items-context-params'
import { defineMethod } from '../core'
import { botItemsForClient } from './bots-items-waiting-compat'

export const BOT_ITEMS_LIST_BY_CONTEXT = defineMethod({
  name: 'bots.items.listByContext',
  permission: 'workspace',
  share: 'not-shared',
  params: BotItemsListByContext,
  handler: async (params, context) => {
    const { runtime } = context
    runtime.bots.assertEnabled()
    const filter: BotItemContextBindingFilter = {
      ...(params.groupId !== undefined ? { groupId: params.groupId } : {}),
      ...(params.botId !== undefined ? { botId: params.botId } : {}),
      ...(params.sessionId !== undefined ? { sessionId: params.sessionId } : {}),
      ...(params.tabId !== undefined ? { tabId: params.tabId } : {}),
      ...(params.role !== undefined ? { role: params.role } : {}),
      ...(params.state !== undefined ? { state: params.state } : {})
    }
    const { bindings, items } = await runtime.botItems.store().listItemsByContext(filter)
    return {
      bindings,
      items: botItemsForClient(await runtime.botItems.views(items), context)
    }
  }
})
