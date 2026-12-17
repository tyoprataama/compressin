import { describe, expect, it } from 'vitest'
import { fitToTarget, type Attempt } from './targetSize'

// Encoder palsu: ukuran naik dengan kualitas dan luas piksel, seperti JPEG sungguhan.
const fakeEncoder = (base: number, floor = 0) => async ({ quality, scale }: Attempt) => {
  const size = Math.round(floor + base * scale * scale * (0.15 + quality))
  return { size, value: size }
}

describe('fitToTarget', () => {
  it('memakai kualitas tertinggi kalau sudah muat', async () => {
    const r = await fitToTarget(fakeEncoder(100_000), 1_000_000)
    expect(r.ok).toBe(true)
    if (r.ok) expect(r.best.quality).toBe(0.92)
  })

  it.each([100_000, 200_000, 500_000, 1_000_000, 2_000_000, 123_457])('tidak pernah melebihi target %i', async (target) => {
    for (const base of [800_000, 3_200_000, 9_000_000, 40_000_000]) {
      const r = await fitToTarget(fakeEncoder(base), target)
      expect(r.ok).toBe(true)
      if (r.ok) expect(r.best.size).toBeLessThanOrEqual(target)
    }
  })

  it('mencari kualitas, bukan langsung ke kualitas minimum', async () => {
    // ukuran = 1 jt × (0,15 + q) → kualitas terbaik yang muat di 800 rb adalah 0,65
    const r = await fitToTarget(fakeEncoder(1_000_000), 800_000)
    expect(r.ok).toBe(true)
    if (r.ok) {
      expect(r.best.scale).toBe(1)
      expect(r.best.quality).toBeGreaterThan(0.6)
      expect(r.best.size).toBeGreaterThan(750_000) // dekat target, tidak terlalu kecil
    }
  })

  it('mengecilkan resolusi kalau kualitas minimum masih kebesaran', async () => {
    const r = await fitToTarget(fakeEncoder(3_200_000), 200_000)
    expect(r.ok).toBe(true)
    if (r.ok) expect(r.best.scale).toBeLessThan(1)
  })

  it('target mustahil: ok=false dan memberi hasil terkecil', async () => {
    // floor = bagian file yang tidak bisa dikecilkan (mis. teks PDF)
    const r = await fitToTarget(fakeEncoder(1_000_000, 300_000), 100_000)
    expect(r.ok).toBe(false)
    if (!r.ok) {
      expect(r.smallest.size).toBeGreaterThan(100_000)
      expect(r.smallest.quality).toBe(0.45)
      expect(r.smallest.scale).toBe(0.05)
    }
  })

  it('jumlah percobaan wajar (±6–10 untuk kasus biasa)', async () => {
    const r = await fitToTarget(fakeEncoder(1_000_000), 600_000)
    expect(r.tries).toBeGreaterThanOrEqual(6)
    expect(r.tries).toBeLessThanOrEqual(10)
  })

  it('bisa dibatalkan', async () => {
    const ac = new AbortController()
    ac.abort()
    await expect(fitToTarget(fakeEncoder(1_000_000), 100, { signal: ac.signal })).rejects.toThrow()
  })
})
