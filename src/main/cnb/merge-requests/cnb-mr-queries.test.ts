import { describe, expect, it } from 'vitest'
import {
  CNB_MR_PAGE_SIZE_MAX,
  CNB_MR_PAGE_SIZE_MIN,
  clampCnbMRPageSize,
  inferCnbMRTotalPages
} from './cnb-mr-queries'

describe('clampCnbMRPageSize', () => {
  it('clamps a negative limit up to the minimum', () => {
    expect(clampCnbMRPageSize(-5)).toBe(CNB_MR_PAGE_SIZE_MIN)
    expect(clampCnbMRPageSize(-1)).toBe(10)
  })

  it('clamps zero and small limits up to the minimum', () => {
    expect(clampCnbMRPageSize(0)).toBe(10)
    expect(clampCnbMRPageSize(1)).toBe(10)
    expect(clampCnbMRPageSize(9)).toBe(10)
  })

  it('keeps in-range limits unchanged', () => {
    expect(clampCnbMRPageSize(10)).toBe(10)
    expect(clampCnbMRPageSize(20)).toBe(20)
    expect(clampCnbMRPageSize(100)).toBe(100)
  })

  it('clamps limits above the maximum down to it', () => {
    expect(clampCnbMRPageSize(101)).toBe(CNB_MR_PAGE_SIZE_MAX)
    expect(clampCnbMRPageSize(1000)).toBe(100)
  })

  it('falls back to the minimum for non-finite limits', () => {
    expect(clampCnbMRPageSize(Number.NaN)).toBe(10)
    expect(clampCnbMRPageSize(Number.POSITIVE_INFINITY)).toBe(10)
  })

  it('truncates fractional limits', () => {
    expect(clampCnbMRPageSize(20.9)).toBe(20)
  })
})

describe('inferCnbMRTotalPages', () => {
  it('keeps the current page when the page is partial', () => {
    expect(inferCnbMRTotalPages(1, 10, 9)).toBe(1)
  })

  it('adds a page when the page is full', () => {
    expect(inferCnbMRTotalPages(1, 10, 10)).toBe(2)
  })

  it('keeps the current page for a partial later page', () => {
    expect(inferCnbMRTotalPages(3, 20, 15)).toBe(3)
  })

  it('treats an empty page as the last one', () => {
    expect(inferCnbMRTotalPages(4, 20, 0)).toBe(4)
  })
})
