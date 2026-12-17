import { describe, expect, it } from 'vitest'
import { boxMean, refineMatte } from './matting'

const naiveBox = (src: Float32Array, w: number, h: number, r: number) => {
  const out = new Float32Array(w * h)
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      let s = 0
      let n = 0
      for (let j = Math.max(0, y - r); j <= Math.min(h - 1, y + r); j++)
        for (let i = Math.max(0, x - r); i <= Math.min(w - 1, x + r); i++) {
          s += src[j * w + i]
          n++
        }
      out[y * w + x] = s / n
    }
  return out
}

describe('boxMean', () => {
  it('sama dengan cara lambat, termasuk di tepi', () => {
    const [w, h] = [13, 9]
    const src = Float32Array.from({ length: w * h }, (_, i) => Math.sin(i * 1.7) + 1)
    for (const r of [0, 1, 3, 20]) {
      const a = boxMean(src, w, h, r)
      const b = naiveBox(src, w, h, r)
      a.forEach((v, i) => expect(v).toBeCloseTo(b[i], 4))
    }
  })
})

const HAIR = [0.1, 0.08, 0.06]
const RED = [0.85, 0.15, 0.15]
const SKIN = [0.95, 0.8, 0.72]
const EAR = [0.8, 0.55, 0.5] // kulit telinga yang teduh: kemerahan, dekat ke latar merah
const SUIT = [0.05, 0.05, 0.06]
const [W, H] = [80, 60]

/** Pas foto mini: latar merah, orang di x 20–59 dan y ≥ 15 (badan menyentuh bawah). */
function portrait(bg: (x: number, y: number) => number[] = () => RED) {
  const I = new Float32Array(W * H * 3)
  const p = new Float32Array(W * H)
  const set = (x: number, y: number, c: number[]) => c.forEach((v, k) => (I[(y * W + x) * 3 + k] = v))
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const person = x >= 20 && x < 60 && y >= 15
      let c = bg(x, y)
      if (person) c = y >= 45 ? SUIT : x < 23 ? EAR : x >= 50 ? HAIR : SKIN
      if (person && x >= 38 && x <= 42 && y >= 28 && y <= 32) c = RED // bibir merah
      // helai rambut tipis di luar tepi kanan: 50% rambut + 50% latar
      if (y >= 18 && y < 40 && x >= 60 && x < 63) c = c.map((v, k) => 0.5 * HAIR[k] + 0.5 * v)
      set(x, y, c)
      // masker AI: meleset 3 px ke latar di kiri, berlubang di jas
      const aiPerson = x >= 17 && x < 60 && y >= 15 && !(y >= 50 && x >= 27 && x <= 33)
      p[y * W + x] = aiPerson ? 1 : 0
    }
  return { I, p }
}
const at = (a: Float32Array, x: number, y: number) => a[y * W + x]

describe('refineMatte, latar polos', () => {
  const { I, p } = portrait()
  const { alpha, fg, plain } = refineMatte(I, p, W, H, 3)
  it('mengenali latar polos', () => expect(plain).toBe(true))
  it('sisa merah yang ikut terbawa AI dibuang', () => {
    expect(at(p, 18, 30)).toBe(1)
    expect(at(alpha, 18, 30)).toBeLessThan(0.05)
  })
  it('telinga kemerahan tetap utuh', () => expect(at(alpha, 21, 30)).toBeGreaterThan(0.95))
  it('lubang AI di jas hitam ditambal', () => {
    expect(at(p, 30, 55)).toBe(0)
    expect(at(alpha, 30, 55)).toBeGreaterThan(0.95)
  })
  it('kulit telinga tidak berubah jadi biru kehijauan', () => {
    for (const x of [20, 21, 22]) {
      const i = (30 * W + x) * 3
      expect(fg[i]).toBeGreaterThanOrEqual(fg[i + 1]) // tetap hangat: merah ≥ hijau
      expect(fg[i]).toBeGreaterThanOrEqual(Math.min(I[i], SKIN[0]) - 1e-6)
    }
    const inside = (30 * W + 22) * 3 // tidak menempel latar → warnanya persis asli
    expect([fg[inside], fg[inside + 1], fg[inside + 2]]).toEqual([I[inside], I[inside + 1], I[inside + 2]])
  })
  it('bibir merah (warna sama dengan latar) tetap utuh', () => expect(at(alpha, 40, 30)).toBe(1))
  it('latar jauh tetap transparan', () => expect(at(alpha, 5, 5)).toBe(0))
  it('helai rambut tipis: warnanya bersih dari merah', () => {
    const i = (25 * W + 61) * 3
    expect(I[i]).toBeGreaterThan(0.4) // aslinya kemerahan
    expect(at(alpha, 61, 25)).toBeGreaterThan(0.45)
    expect(fg[i]).toBeCloseTo(HAIR[0], 1)
    expect(fg[i + 1]).toBeCloseTo(HAIR[1], 1)
  })
})

describe('refineMatte, latar ramai', () => {
  it('ikut masker AI', () => {
    const noise = (x: number, y: number) => [0, 1, 2].map((k) => (Math.sin(x * 12.9 + y * 78.2 + k * 3.1) * 43758.5453) % 1).map(Math.abs)
    const { I, p } = portrait(noise)
    const { alpha, plain } = refineMatte(I, p, W, H, 3)
    expect(plain).toBe(false)
    expect(at(alpha, 18, 30)).toBe(1)
    expect(at(alpha, 30, 55)).toBe(0)
    expect(at(alpha, 5, 5)).toBe(0)
  })
})
