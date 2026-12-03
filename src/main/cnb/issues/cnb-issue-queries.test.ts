import { describe, expect, it } from 'vitest'
import {
  CNB_PAGE_SIZE_MAX,
  CNB_PAGE_SIZE_MIN,
  clampCnbPageSize,
  inferCnbTotalPages
} from './cnb-issue-queries'

describe('clampCnbPageSize', () => {
  it('clamps a negative limit up to the minimum', () => {
    expect(clampCnbPageSize(-5)).toBe(CNB_PAGE_SIZE_MIN)
    expect(clampCnbPageSize(-1)).toBe(10)
  })

  it('clamps zero and small limits up to the minimum', () => {
    expect(clampCnbPageSize(0)).toBe(10)
    expect(clampCnbPageSize(1)).toBe(10)
    expect(clampCnbPageSize(9)).toBe(10)
  })

  it('keeps in-range limits unchanged', () => {
    expect(clampCnbPageSize(10)).toBe(10)
    expect(clampCnbPageSize(20)).toBe(20)
    expect(clampCnbPageSize(100)).toBe(100)
  })

  it('clamps limits above the maximum down to 100', () => {
    expect(clampCnbPageSize(101)).toBe(CNB_PAGE_SIZE_MAX)
    expect(clampCnbPageSize(1000)).toBe(100)
  })

  it('falls back to the minimum for non-finite input', () => {
    expect(clampCnbPageSize(Number.NaN)).toBe(10)
    expect(clampCnbPageSize(Number.POSITIVE_INFINITY)).toBe(10)
  })
})

describe('inferCnbTotalPages', () => {
  it('keeps the current page when the page came back short', () => {
    expect(inferCnbTotalPages(1, 20, 0)).toBe(1)
    expect(inferCnbTotalPages(1, 20, 19)).toBe(1)
    expect(inferCnbTotalPages(3, 50, 1)).toBe(3)
  })

  it('probes one page further when the page came back full', () => {
    expect(inferCnbTotalPages(1, 20, 20)).toBe(2)
    expect(inferCnbTotalPages(4, 100, 100)).toBe(5)
  })
})
