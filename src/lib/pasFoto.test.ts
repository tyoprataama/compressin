import { describe, expect, it } from 'vitest'
import { CM_SIZES, INCH_SIZES, cropRect, customSize, outputSize, parseHex, setJpegDpi, setPngDpi, sheetLayout } from './pasFoto'
import { crc32 } from './zip'

describe('ukuran pas foto 300 DPI', () => {
  it('cm dan inci benar', () => {
    expect(CM_SIZES.map((s) => [s.w, s.h])).toEqual([
      [236, 354],
      [354, 472],
      [472, 709],
    ])
    expect(INCH_SIZES.map((s) => [s.w, s.h])).toEqual([
      [600, 600],
      [1050, 1500],
      [1200, 1800],
    ])
    expect(INCH_SIZES.every((s) => s.unit === 'in') && CM_SIZES.every((s) => s.unit === 'cm')).toBe(true)
  })
  it('ukuran sendiri', () => {
    expect(customSize(3.5, 4.5, 'cm')).toMatchObject({ w: 413, h: 531 })
    expect(customSize(400, 600, 'px')).toMatchObject({ w: 400, h: 600 })
    expect(typeof customSize(0, 4, 'cm')).toBe('string')
    expect(typeof customSize(10, 600, 'px')).toBe('string')
    expect(typeof customSize(NaN, 4, 'cm')).toBe('string')
  })
})

describe('potongan foto', () => {
  it('tidak pernah gepeng dan tidak keluar dari foto', () => {
    for (const [W, H] of [
      [4032, 3024],
      [1000, 3000],
      [500, 500],
    ])
      for (const aspect of [3 / 4, 2 / 3, 1, 7 / 10])
        for (const zoom of [0.5, 1, 1.7, 4])
          for (const [cx, cy] of [
            [0, 0],
            [0.5, 0.5],
            [1, 1],
            [0.9, 0.1],
          ]) {
            const r = cropRect(W, H, aspect, zoom, cx, cy)
            expect(r.w / r.h).toBeCloseTo(aspect, 6)
            expect(r.x).toBeGreaterThanOrEqual(0)
            expect(r.y).toBeGreaterThanOrEqual(0)
            expect(r.x + r.w).toBeLessThanOrEqual(W + 1e-6)
            expect(r.y + r.h).toBeLessThanOrEqual(H + 1e-6)
          }
  })
  it('zoom 1 memakai tinggi penuh foto mendatar', () => {
    const r = cropRect(4032, 3024, 3 / 4, 1, 0.5, 0.5)
    expect(r.h).toBe(3024)
    expect(r.x).toBeCloseTo((4032 - 2268) / 2)
  })
})

describe('lembar cetak 4R', () => {
  it('jumlah foto per lembar', () => {
    expect(sheetLayout(1200, 1800, 354, 472).spots).toHaveLength(9)
    expect(sheetLayout(1200, 1800, 236, 354).spots).toHaveLength(18) // kertas mendatar 6×3
    expect(sheetLayout(1200, 1800, 472, 709).spots).toHaveLength(4)
  })
  it('semua foto di dalam kertas dan tidak bertumpuk', () => {
    const { width, height, spots } = sheetLayout(1200, 1800, 354, 472)
    for (const s of spots) {
      expect(s.x).toBeGreaterThanOrEqual(0)
      expect(s.x + 354).toBeLessThanOrEqual(width)
      expect(s.y + 472).toBeLessThanOrEqual(height)
    }
    expect(new Set(spots.map((s) => `${s.x},${s.y}`)).size).toBe(spots.length)
  })
})

describe('DPI di JPEG', () => {
  it('mengisi kepala JFIF', () => {
    const head = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 16, 74, 70, 73, 70, 0, 1, 1, 0, 0, 1, 0, 1, 0, 0])
    const out = setJpegDpi(head, 300)
    expect([...out.slice(13, 18)]).toEqual([1, 1, 44, 1, 44])
    expect(head[13]).toBe(0) // asli tidak diubah
  })
  it('membiarkan file non-JFIF', () => {
    const exif = new Uint8Array([0xff, 0xd8, 0xff, 0xe1, 0, 0])
    expect(setJpegDpi(exif, 300)).toBe(exif)
  })
})

describe('resolusi file', () => {
  const s3x4 = { w: 354, h: 472 }
  it('600 DPI = dua kali piksel, kalau fotonya cukup besar', () => {
    expect(outputSize(s3x4, 1600, 600)).toEqual({ k: 2, w: 708, h: 944, dpi: 600 })
  })
  it('tidak memperbesar melebihi foto asli; DPI ikut menyesuaikan', () => {
    expect(outputSize(s3x4, 628, 600)).toEqual({ k: 628 / 354, w: 628, h: 837, dpi: 532 })
  })
  it('maksimal = sebesar potongan foto', () => expect(outputSize(s3x4, 1500, 0).w).toBe(1500))
  it('foto kecil: tetap ukuran standar 300 DPI', () => expect(outputSize(s3x4, 200, 600)).toEqual({ k: 1, w: 354, h: 472, dpi: 300 }))
  it('lembar 4R 600 DPI memuat jumlah foto yang sama', () => {
    expect(sheetLayout(2400, 3600, 708, 944, 48, 72).spots).toHaveLength(9)
  })
})

describe('kode warna', () => {
  it('menerima berbagai tulisan', () => {
    expect(parseHex('#1565C0')).toBe('#1565c0')
    expect(parseHex(' 1565c0 ')).toBe('#1565c0')
    expect(parseHex('#ABC')).toBe('#aabbcc')
  })
  it('menolak yang bukan kode warna', () => {
    for (const t of ['', '#', '#12345', '#1234567', 'merah', '#GGGGGG']) expect(parseHex(t)).toBeNull()
  })
})

describe('DPI di PNG', () => {
  const chunk = (type: string, data: number[]) => {
    const body = new Uint8Array([...type].map((c) => c.charCodeAt(0)).concat(data))
    const len = data.length
    const crc = crc32(body)
    return [len >>> 24, (len >> 16) & 255, (len >> 8) & 255, len & 255, ...body, crc >>> 24, (crc >> 16) & 255, (crc >> 8) & 255, crc & 255]
  }
  const sig = [137, 80, 78, 71, 13, 10, 26, 10]
  const ihdr = chunk('IHDR', [0, 0, 0, 1, 0, 0, 0, 1, 8, 6, 0, 0, 0])
  const names = (b: Uint8Array) => {
    const out: string[] = []
    for (let at = 8; at < b.length; ) {
      const len = (b[at] << 24) | (b[at + 1] << 16) | (b[at + 2] << 8) | b[at + 3]
      out.push(String.fromCharCode(...b.subarray(at + 4, at + 8)))
      at += 12 + len
    }
    return out
  }
  it('menyisipkan pHYs 300 DPI setelah IHDR, CRC benar', () => {
    const png = new Uint8Array([...sig, ...ihdr, ...chunk('IDAT', [1, 2, 3]), ...chunk('IEND', [])])
    const out = setPngDpi(png, 300)
    expect(names(out)).toEqual(['IHDR', 'pHYs', 'IDAT', 'IEND'])
    const p = out.subarray(33, 54)
    const dv = new DataView(p.buffer, p.byteOffset)
    expect(dv.getUint32(8)).toBe(11811) // 300 / 0,0254
    expect(p[16]).toBe(1)
    expect(dv.getUint32(17)).toBe(crc32(p.subarray(4, 17)))
  })
  it('mengganti pHYs lama, tidak dobel', () => {
    const png = new Uint8Array([...sig, ...ihdr, ...chunk('pHYs', [0, 0, 0, 1, 0, 0, 0, 1, 0]), ...chunk('IEND', [])])
    expect(names(setPngDpi(png, 300))).toEqual(['IHDR', 'pHYs', 'IEND'])
  })
  it('membiarkan file bukan PNG', () => {
    const jpg = new Uint8Array([0xff, 0xd8, 0xff])
    expect(setPngDpi(jpg, 300)).toBe(jpg)
  })
})

describe('label inci', () => {
  it('jelas berbeda dari cm', () => {
    expect(INCH_SIZES.map((s) => [s.sub, s.tag])).toEqual([
      ['600×600 px', '2×2 inci'],
      ['3,5×5 in', '3R · 3,5×5 inci'],
      ['4×6 in', '4R · 4×6 inci'],
    ])
  })
})
