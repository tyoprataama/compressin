import { describe, expect, it } from 'vitest'
import { formatRanges, parseRanges, viewToPdf } from './pdfOps'
import { crc32, makeZip } from './zip'

describe('rentang halaman', () => {
  it('membaca rentang campuran', () => {
    expect(parseRanges('1-3, 5, 8-', 10)).toEqual([0, 1, 2, 4, 7, 8, 9])
    expect(parseRanges(' 2 ;4', 5)).toEqual([1, 3])
    expect(parseRanges('-2', 5)).toEqual([0, 1])
  })
  it('menolak yang tidak valid', () => {
    expect(typeof parseRanges('', 5)).toBe('string')
    expect(typeof parseRanges('0', 5)).toBe('string')
    expect(typeof parseRanges('3-9', 5)).toBe('string')
    expect(typeof parseRanges('a', 5)).toBe('string')
    expect(typeof parseRanges('4-2', 5)).toBe('string')
  })
  it('menulis rentang ringkas', () => {
    expect(formatRanges([4, 0, 1, 2, 7])).toBe('1-3, 5, 8')
    expect(formatRanges([])).toBe('')
  })
})

describe('posisi tanda tangan pada halaman diputar', () => {
  const [W, H] = [600, 800]
  it('tanpa putaran: kiri atas tampilan = kiri atas halaman', () => {
    expect(viewToPdf(0, W, H, 0, 0)).toEqual([0, 800])
    expect(viewToPdf(0, W, H, 1, 1)).toEqual([600, 0])
  })
  it.each([90, 180, 270])('putaran %i: keempat sudut tampilan jatuh di sudut halaman', (r) => {
    const corners = [
      [0, 0],
      [1, 0],
      [0, 1],
      [1, 1],
    ].map(([x, y]) => viewToPdf(r, W, H, x, y).join(','))
    expect(new Set(corners)).toEqual(new Set(['0,0', '600,0', '0,800', '600,800']))
  })
  it('putaran 90: kiri atas tampilan = kiri bawah halaman asli', () => {
    // Halaman diputar 90° searah jarum jam: sudut kiri-bawah asli naik ke kiri-atas.
    expect(viewToPdf(90, W, H, 0, 0)).toEqual([0, 0])
  })
})

describe('zip', () => {
  it('crc32 sesuai standar', () => {
    expect(crc32(new TextEncoder().encode('123456789'))).toBe(0xcbf43926)
  })
  it('struktur zip benar', async () => {
    const data = new TextEncoder().encode('halo')
    const z = new Uint8Array(await makeZip([{ name: 'a.txt', data }]).arrayBuffer())
    const v = new DataView(z.buffer)
    expect(v.getUint32(0, true)).toBe(0x04034b50)
    expect(v.getUint32(z.length - 22, true)).toBe(0x06054b50)
    expect(z.length).toBe(30 + 5 + 4 + 46 + 5 + 22)
  })
})
