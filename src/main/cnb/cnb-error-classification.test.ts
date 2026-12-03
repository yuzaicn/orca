import { describe, expect, it } from 'vitest'
import { classifyCnbError } from './cnb-error-classification'

describe('classifyCnbError', () => {
  it('classifies a missing credential as permission_denied', () => {
    const err = new Error('未找到有效的登录凭证，请执行 cnb login')
    expect(classifyCnbError(err)).toEqual({
      type: 'permission_denied',
      message: 'CNB is not signed in. Run cnb login.'
    })
  })

  it('classifies 未登录 as permission_denied', () => {
    expect(classifyCnbError(new Error('未登录')).type).toBe('permission_denied')
  })

  it('classifies a 404 as not_found', () => {
    expect(classifyCnbError(new Error('404 not found')).type).toBe('not_found')
  })

  it('classifies a timeout as network_error', () => {
    expect(classifyCnbError(new Error('command timed out')).type).toBe('network_error')
  })

  it('classifies a generic error as unknown', () => {
    expect(classifyCnbError(new Error('boom')).type).toBe('unknown')
  })

  it('classifies a thrown non-error as unknown', () => {
    expect(classifyCnbError('boom').type).toBe('unknown')
  })
})
