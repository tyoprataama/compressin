import { describe, expect, it } from 'vitest'
import { cmToPx, inchToPx } from './units'
import { formatBytes, parseNumber, targetBytes } from './format'

describe('cm/inci → piksel di 300 DPI', () => {
  it.each([
    [2, 236],
    [3, 354],
    [4, 472],
    [6, 709],
    [2.54, 300],
  ])('%s cm = %s px', (cm, px) => expect(cmToPx(cm)).toBe(px))

  it.each([
    [2, 600],
    [4, 1200],
    [6, 1800],
    [3.5, 1050],
  ])('%s inci = %s px', (inch, px) => expect(inchToPx(inch)).toBe(px))
})

describe('format', () => {
  it('target memakai 1 KB = 1000 byte (lebih ketat)', () => {
    expect(targetBytes(500, 'KB')).toBe(500_000)
    expect(targetBytes(1.5, 'MB')).toBe(1_500_000)
  })
  it('ukuran tampil gaya Indonesia', () => {
    expect(formatBytes(3_355_443)).toBe('3,2 MB')
    expect(formatBytes(498_688)).toBe('487 KB')
  })
  it('membaca angka dengan koma', () => {
    expect(parseNumber('1,5')).toBe(1.5)
    expect(parseNumber('abc')).toBeNull()
    expect(parseNumber('0')).toBeNull()
  })
})
