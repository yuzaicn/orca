import type { ClassifiedError } from '../../shared/errors/classified-error'
import { isCnbUnauthenticated } from './cnb-response-mapping'

function errorMessage(err: unknown): string {
  if (err instanceof Error) {
    return err.message
  }
  return typeof err === 'string' ? err : ''
}

export function classifyCnbError(err: unknown): ClassifiedError {
  const message = errorMessage(err)
  const text = message.toLowerCase()

  if (
    isCnbUnauthenticated(message) ||
    text.includes('未找到有效的登录凭证') ||
    text.includes('not signed in')
  ) {
    return { type: 'permission_denied', message: 'CNB is not signed in. Run cnb login.' }
  }
  if (text.includes('404') || text.includes('not found')) {
    return { type: 'not_found', message: 'CNB resource not found.', detail: message }
  }
  // ClassifiedError has no timeout type; a timed-out cnb call is a network failure.
  if (text.includes('timeout') || text.includes('timed out')) {
    return { type: 'network_error', message: 'CNB request timed out.', detail: message }
  }
  return { type: 'unknown', message: message || 'Unknown CNB error', detail: message }
}
