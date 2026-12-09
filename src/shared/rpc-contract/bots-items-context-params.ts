import * as z from 'zod'
import { lazyZodSchema } from '../schema/lazy-zod-schema'
import {
  BOT_ITEM_CONTEXT_BINDING_ROLES,
  BOT_ITEM_CONTEXT_BINDING_STATES
} from '../bots/bot-item-context-bindings'
import { OptionalString } from './rpc-param-primitives'

export const BotItemsListByContext = lazyZodSchema(() =>
  z
    .object({
      callerSessionId: OptionalString,
      groupId: OptionalString,
      botId: OptionalString,
      sessionId: OptionalString,
      tabId: OptionalString,
      role: z.enum(BOT_ITEM_CONTEXT_BINDING_ROLES).optional(),
      state: z.enum(BOT_ITEM_CONTEXT_BINDING_STATES).optional()
    })
    .refine(
      (value) =>
        value.groupId !== undefined ||
        value.botId !== undefined ||
        value.sessionId !== undefined ||
        value.tabId !== undefined,
      { message: 'Provide at least one context filter: groupId, botId, sessionId, or tabId.' }
    )
)

export type BotItemsListByContextParams = z.infer<typeof BotItemsListByContext>
