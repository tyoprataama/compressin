import { canvasToBlob, context2d, makeCanvas } from './image'
import { fitToTarget } from './targetSize'
import { DPI, cmToPx, inchToPx } from './units'
import { crc32 } from './zip'

export type PhotoSize = { id: string; label: string; sub: string; tag: string; unit: 'cm' | 'in'; w: number; h: number }

const cm = (w: number, h: number): PhotoSize => ({
  id: `${w}x${h}cm`,
  label: `${w}×${h} cm`,
  sub: `${cmToPx(w)}×${cmToPx(h)} px`,
  tag: `${w}×${h} cm`,
  unit: 'cm',
  w: cmToPx(w),
  h: cmToPx(h),
})
const inch = (id: string, label: string, w: number, h: number): PhotoSize => {
  const n = (x: number) => String(x).replace('.', ',')
  return { id, label, sub: label === id ? `${n(w)}×${n(h)} in` : `${inchToPx(w)}×${inchToPx(h)} px`, tag: `${label === id ? `${label} · ` : ''}${n(w)}×${n(h)} inci`, unit: 'in', w: inchToPx(w), h: inchToPx(h) }
}

export const CM_SIZES = [cm(2, 3), cm(3, 4), cm(4, 6)]
export const INCH_SIZES = [inch('2x2in', '2×2 in', 2, 2), inch('3R', '3R', 3.5, 5), inch('4R', '4R', 4, 6)]

/** Ukuran sendiri dalam cm (1–30) atau px (50–6000). Mengembalikan pesan galat kalau tidak masuk akal. */
export function customSize(w: number, h: number, unit: 'cm' | 'px'): PhotoSize | string {
  const [lo, hi] = unit === 'cm' ? [1, 30] : [50, 6000]
  if (!(w >= lo && w <= hi && h >= lo && h <= hi)) return `Ukuran harus ${lo}–${hi} ${unit}.`
  const n = (x: number) => String(x).replace('.', ',')
  const [pw, ph] = unit === 'cm' ? [cmToPx(w), cmToPx(h)] : [Math.round(w), Math.round(h)]
  const label = `${n(w)}×${n(h)} ${unit}`
  return { id: 'custom', label, sub: `${pw}×${ph} px`, tag: label, unit: 'cm', w: pw, h: ph }
}

export type Crop = { x: number; y: number; w: number; h: number; cx: number; cy: number }

/**
 * Bagian foto yang masuk bingkai. Rasio selalu sama dengan bingkai (foto tidak pernah gepeng),
 * zoom 1 = bingkai terbesar yang muat, dan bingkai tidak pernah keluar dari foto.
 * cx, cy = titik tengah bingkai (0–1 dari lebar/tinggi foto), dikembalikan sudah dibatasi.
 */
export function cropRect(imgW: number, imgH: number, aspect: number, zoom: number, cx: number, cy: number): Crop {
  let [w, h] = imgW / imgH > aspect ? [imgH * aspect, imgH] : [imgW, imgW / aspect]
  const z = Math.max(1, zoom)
  w /= z
  h /= z
  const x = Math.min(imgW - w, Math.max(0, cx * imgW - w / 2))
  const y = Math.min(imgH - h, Math.max(0, cy * imgH - h / 2))
  return { x, y, w, h, cx: (x + w / 2) / imgW, cy: (y + h / 2) / imgH }
}

/** Tata letak lembar cetak: sebanyak mungkin foto, kertas tegak atau mendatar, posisi di tengah. */
export function sheetLayout(sheetW: number, sheetH: number, w: number, h: number, gap = 24, margin = 36) {
  const fit = (W: number, H: number) => {
    const cols = Math.max(0, Math.floor((W - 2 * margin + gap) / (w + gap)))
    const rows = Math.max(0, Math.floor((H - 2 * margin + gap) / (h + gap)))
    const x0 = (W - (cols * w + (cols - 1) * gap)) / 2
    const y0 = (H - (rows * h + (rows - 1) * gap)) / 2
    const spots = Array.from({ length: cols * rows }, (_, i) => ({ x: Math.round(x0 + (i % cols) * (w + gap)), y: Math.round(y0 + Math.floor(i / cols) * (h + gap)) }))
    return { width: W, height: H, spots }
  }
  const a = fit(sheetW, sheetH)
  const b = fit(sheetH, sheetW)
  return b.spots.length > a.spots.length ? b : a
}

/** Tulis 300 DPI ke kepala JFIF supaya aplikasi cetak membaca ukuran fisik yang benar. */
export function setJpegDpi(bytes: Uint8Array, dpi: number): Uint8Array {
  const jfif = bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff && bytes[3] === 0xe0 && String.fromCharCode(...bytes.slice(6, 11)) === 'JFIF\0'
  if (!jfif) return bytes
  const out = bytes.slice()
  out[13] = 1 // satuan: titik per inci
  out[14] = out[16] = dpi >> 8
  out[15] = out[17] = dpi & 0xff
  return out
}

/** Tulis DPI ke PNG (chunk pHYs, tepat setelah IHDR); pHYs lama diganti. */
export function setPngDpi(bytes: Uint8Array, dpi: number): Uint8Array {
  const sig = [137, 80, 78, 71, 13, 10, 26, 10]
  if (bytes.length < 33 || !sig.every((v, i) => bytes[i] === v)) return bytes
  const chunk = new Uint8Array(21)
  const dv = new DataView(chunk.buffer)
  const ppm = Math.round(dpi / 0.0254) // titik per meter
  dv.setUint32(0, 9)
  chunk.set([112, 72, 89, 115], 4) // "pHYs"
  dv.setUint32(8, ppm)
  dv.setUint32(12, ppm)
  chunk[16] = 1 // satuan: meter
  dv.setUint32(17, crc32(chunk.subarray(4, 17)))
  const parts: Uint8Array[] = [bytes.subarray(0, 33), chunk] // tanda PNG + IHDR, lalu pHYs baru
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  for (let at = 33; at + 12 <= bytes.length; ) {
    const end = at + 12 + view.getUint32(at)
    if (String.fromCharCode(...bytes.subarray(at + 4, at + 8)) !== 'pHYs') parts.push(bytes.subarray(at, end))
    at = end
  }
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0))
  parts.reduce((at, p) => (out.set(p, at), at + p.length), 0)
  return out
}

/**
 * Ukuran file pas foto untuk DPI yang diminta (`dpi` 0 = sebesar foto aslinya).
 * Tidak pernah memperbesar melebihi piksel foto (tidak menambah detail), tapi tidak kurang dari 300 DPI.
 * Ukuran cetak tetap sama karena DPI yang ditulis ke file ikut disesuaikan.
 */
export function outputSize(size: { w: number; h: number }, cropW: number, dpi: number) {
  const k = Math.max(1, Math.min(dpi ? dpi / DPI : Infinity, cropW / size.w))
  const w = Math.round(size.w * k)
  return { k, w, h: Math.round(size.h * k), dpi: Math.round((DPI * w) / size.w) }
}

/** Kode warna "#1565C0", "1565c0", atau "#abc" → "#1565c0". null kalau bukan kode warna. */
export function parseHex(text: string): string | null {
  const h = text.trim().replace(/^#/, '').toLowerCase()
  if (/^[0-9a-f]{6}$/.test(h)) return `#${h}`
  if (/^[0-9a-f]{3}$/.test(h)) return `#${[...h].map((c) => c + c).join('')}`
  return null
}

// ——— Bagian yang memakai kanvas (browser) ———

/** Gambar potongan foto ke ukuran akhir; latar diisi warna (berguna kalau latar asli sudah dihapus). */
export function renderPhoto(src: CanvasImageSource, crop: Crop, w: number, h: number, bg: string): HTMLCanvasElement {
  const c = makeCanvas(w, h)
  const ctx = context2d(c)
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, w, h)
  ctx.drawImage(src, crop.x, crop.y, crop.w, crop.h, 0, 0, w, h)
  return c
}

/** JPEG dengan DPI tertulis (bawaan 300) supaya ukuran cetaknya terbaca benar. */
export async function jpeg300(c: HTMLCanvasElement, quality: number, dpi = DPI): Promise<Blob> {
  const bytes = new Uint8Array(await (await canvasToBlob(c, 'image/jpeg', quality)).arrayBuffer())
  return new Blob([setJpegDpi(bytes, dpi) as BlobPart], { type: 'image/jpeg' })
}

/** PNG (bisa transparan) dengan DPI tertulis (bawaan 300). */
export async function png300(c: HTMLCanvasElement, dpi = DPI): Promise<Blob> {
  const bytes = new Uint8Array(await (await canvasToBlob(c, 'image/png')).arrayBuffer())
  return new Blob([setPngDpi(bytes, dpi) as BlobPart], { type: 'image/png' })
}

/** JPEG ≤ target tanpa mengubah ukuran piksel (ukuran cetak harus tetap). null = tidak mungkin, plus ukuran terkecil. */
export async function encodePhoto(c: HTMLCanvasElement, target: number | null, dpi = DPI): Promise<{ blob: Blob } | { smallest: number }> {
  if (!target) return { blob: await jpeg300(c, 0.95, dpi) }
  const r = await fitToTarget(async ({ quality }) => {
    const blob = await jpeg300(c, quality, dpi)
    return { size: blob.size, value: blob }
  }, target, { minQuality: 0.4, maxQuality: 0.95, startScale: 1, minScale: 1 })
  return r.ok ? { blob: r.best.value } : { smallest: r.smallest.size }
}

/** Lembar 4R (4×6 inci) berisi pas foto berulang, dengan garis potong tipis. `k` = DPI/300. */
export function renderSheet(photo: HTMLCanvasElement, k = 1): HTMLCanvasElement {
  const { width, height, spots } = sheetLayout(Math.round(1200 * k), Math.round(1800 * k), photo.width, photo.height, 24 * k, 36 * k)
  const c = makeCanvas(width, height)
  const ctx = context2d(c)
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, width, height)
  ctx.strokeStyle = '#c8c8c8'
  ctx.lineWidth = Math.max(1, Math.round(k))
  for (const s of spots) {
    ctx.drawImage(photo, s.x, s.y)
    ctx.strokeRect(s.x - 0.5, s.y - 0.5, photo.width + 1, photo.height + 1)
  }
  return c
}
