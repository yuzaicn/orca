import { describe, expect, it } from 'vitest'
import { parseCnbJsonList, parseCnbStatus } from './cnb-response-mapping'

describe('parseCnbJsonList', () => {
  it('unwraps a {status, data} envelope', () => {
    const stdout = JSON.stringify({ status: 200, data: [{ id: 1 }] })
    expect(parseCnbJsonList(stdout)).toEqual([{ id: 1 }])
  })

  it('accepts a compact array', () => {
    const stdout = JSON.stringify([{ id: 2 }])
    expect(parseCnbJsonList(stdout)).toEqual([{ id: 2 }])
  })

  it('returns [] for an envelope without a numeric status', () => {
    const stdout = JSON.stringify({ data: [{ id: 3 }] })
    expect(parseCnbJsonList(stdout)).toEqual([])
  })

  it('returns [] for a numeric status whose data is not an array', () => {
    const stdout = JSON.stringify({ status: 200, data: { id: 4 } })
    expect(parseCnbJsonList(stdout)).toEqual([])
  })

  it('returns [] for an object without data', () => {
    expect(parseCnbJsonList(JSON.stringify({ status: 200 }))).toEqual([])
  })

  it('returns [] for invalid JSON', () => {
    expect(parseCnbJsonList('not json')).toEqual([])
  })

  it('returns [] for empty input', () => {
    expect(parseCnbJsonList('')).toEqual([])
  })

  it('returns [] for a JSON null', () => {
    expect(parseCnbJsonList('null')).toEqual([])
  })
})

describe('parseCnbStatus', () => {
  it('reports signed out for the 未登录 prompt', () => {
    const stdout = '⚠️  未登录，请执行 `cnb login` 进行授权。'
    expect(parseCnbStatus(stdout)).toEqual({ authenticated: false })
  })

  it('reports signed out for "not logged"', () => {
    expect(parseCnbStatus('not logged in')).toEqual({ authenticated: false })
  })

  it('reports signed out for "not authenticated"', () => {
    expect(parseCnbStatus('Not Authenticated')).toEqual({ authenticated: false })
  })

  it('reports signed in for empty output', () => {
    expect(parseCnbStatus('')).toEqual({ authenticated: true })
  })

  it('reports signed in for arbitrary other output', () => {
    expect(parseCnbStatus('ok')).toEqual({ authenticated: true })
  })
})
