/** The edge-glow setting: on for everyone until they turn it off, and never in the way of anything else that is stored. */
import { afterEach, describe, expect, test, vi } from 'vitest'
import type { CycleConfig } from './cycle'
import { FIXTURE_NOW, MemoryStorage, STORAGE_KEY, allOverrides, allShifts, openMainApp, openNewApp, useMainAppForHalfAYear } from './__fixtures__/harness'

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

const MONTH_15: CycleConfig = { kind: 'month', startDay: 15 }
const blob = (storage: MemoryStorage) => JSON.parse(storage.getItem(STORAGE_KEY)!)

describe('edge glow setting', () => {
  test('on by default, and opening the app writes nothing about it', async () => {
    const storage = new MemoryStorage()
    expect((await openNewApp(storage)).glowEnabled()).toBe(true)
    expect(storage.getItem(STORAGE_KEY)).toBeNull()
  })

  test('off and on again both survive a reload', async () => {
    const storage = new MemoryStorage()
    ;(await openNewApp(storage)).saveGlow(false)
    const off = await openNewApp(storage)
    expect(off.glowEnabled()).toBe(false)
    off.saveGlow(true)
    expect((await openNewApp(storage)).glowEnabled()).toBe(true)
  })

  test('only a stored false turns it off', async () => {
    for (const glow of [null, 0, '', 'false', {}, true]) {
      const storage = new MemoryStorage()
      storage.setItem(STORAGE_KEY, JSON.stringify({ shifts: [], nextId: 1, overrides: {}, settings: { glow } }))
      expect((await openNewApp(storage)).glowEnabled()).toBe(true)
    }
  })

  test('saving the rates or the cycle keeps it, and it keeps them', async () => {
    const storage = new MemoryStorage()
    const store = await openNewApp(storage)
    store.saveGlow(false)
    store.saveSettings(30, 1.3, 1.6)
    store.saveCycle(MONTH_15)
    expect(store.glowEnabled()).toBe(false)
    store.saveGlow(true)
    const reopened = await openNewApp(storage)
    expect([reopened.baseRate(), reopened.satMult(), reopened.sunMult()]).toEqual([30, 1.3, 1.6])
    expect(reopened.cycleConfig()).toEqual(MONTH_15)
  })

  test('turning it off after an update leaves every record, override and rate of the old version alone', async () => {
    const storage = new MemoryStorage()
    await useMainAppForHalfAYear(storage)
    const before = blob(storage)
    const store = await openNewApp(storage)
    store.saveGlow(false)
    expect(blob(storage)).toEqual({ ...before, settings: { ...before.settings, glow: false } })

    // Back on the old version: the same records, still.
    const old = await openMainApp(storage)
    expect(allShifts(old)).toEqual(allShifts(store))
    expect(allOverrides(old)).toEqual(allOverrides(store))
    expect(old.getOpenShift()).toEqual(store.getOpenShift())
  })

  test('a backup carries it, and an older backup without it means on', async () => {
    const from = await openNewApp(new MemoryStorage())
    from.startShift(FIXTURE_NOW)
    const plain = from.exportJson()
    from.saveGlow(false)
    const withOff = from.exportJson()

    const to = await openNewApp(new MemoryStorage())
    to.importJson(withOff)
    expect(to.glowEnabled()).toBe(false)
    to.importJson(plain)
    expect(to.glowEnabled()).toBe(true)
  })
})
