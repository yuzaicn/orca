import { describe, expect, it } from 'vitest'
import { acquire, release } from './cnb-request-admission'

describe('cnb request admission', () => {
  it('holds the fifth caller until a slot frees', async () => {
    const slots = Array.from({ length: 5 }, () => acquire())
    const fifth = slots[4]
    await Promise.all(slots.slice(0, 4))
    let resolved = false
    void fifth.then(() => {
      resolved = true
    })
    // Flush the microtask queue so the fifth promise's .then callback runs if it resolved.
    await new Promise<void>((resolve) => queueMicrotask(() => queueMicrotask(resolve)))
    expect(resolved).toBe(false)
    release()
    await fifth
    expect(resolved).toBe(true)
    for (let i = 0; i < 4; i++) {
      release()
    }
  })

  it('rejects a waiter once its timeout elapses', async () => {
    for (let i = 0; i < 4; i++) {
      await acquire()
    }
    await expect(acquire(100)).rejects.toThrow('Timed out waiting for a CNB operation slot.')
    for (let i = 0; i < 4; i++) {
      release()
    }
  })
})
