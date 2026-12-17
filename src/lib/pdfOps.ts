import { PDFDocument, degrees, type PDFPage } from 'pdf-lib'
import { canvasToBlob, context2d, decodeImage, makeCanvas } from './image'
import { renderPage, type PdfjsDoc } from './pdf'

export type PageRef = { src: number; index: number; rotate: number }

/** Susun PDF baru dari halaman-halaman beberapa PDF sumber (urutan & putaran bebas). */
export async function assemble(sources: PDFDocument[], pages: PageRef[]): Promise<Uint8Array> {
  const out = await PDFDocument.create()
  const copied = new Map<string, PDFPage>()
  // Salin per sumber sekaligus supaya font/gambar yang dipakai bersama tidak terduplikasi.
  for (const [s, doc] of sources.entries()) {
    const idx = [...new Set(pages.filter((p) => p.src === s).map((p) => p.index))]
    if (!idx.length) continue
    const cps = await out.copyPages(doc, idx)
    idx.forEach((i, k) => copied.set(`${s}:${i}`, cps[k]))
  }
  for (const p of pages) {
    const page = copied.get(`${p.src}:${p.index}`)!
    page.setRotation(degrees((((page.getRotation().angle + p.rotate) % 360) + 360) % 360))
    out.addPage(page)
  }
  return out.save({ useObjectStreams: true })
}

/** "1-3, 5, 8-" → indeks halaman (mulai 0). Kosong/tidak valid → pesan galat. */
export function parseRanges(text: string, pageCount: number): number[] | string {
  const out: number[] = []
  const parts = text.split(/[,;]/).map((s) => s.trim()).filter(Boolean)
  if (!parts.length) return 'Pilih minimal satu halaman.'
  for (const part of parts) {
    const m = part.match(/^(\d+)?\s*(?:-\s*(\d+)?)?$/)
    if (!m || (!m[1] && !m[2])) return `“${part}” tidak dikenali. Contoh: 1-3, 5, 8-10`
    const isRange = part.includes('-')
    const a = m[1] ? +m[1] : 1
    const b = isRange ? (m[2] ? +m[2] : pageCount) : a
    if (a < 1 || b > pageCount || a > b) return `Halaman “${part}” di luar 1–${pageCount}.`
    for (let i = a; i <= b; i++) if (!out.includes(i - 1)) out.push(i - 1)
  }
  return out
}

/** Indeks (mulai 0) → teks rentang ringkas, mis. [0,1,2,4] → "1-3, 5". */
export function formatRanges(indices: number[]): string {
  const s = [...indices].sort((x, y) => x - y)
  const out: string[] = []
  for (let i = 0; i < s.length; ) {
    let j = i
    while (j + 1 < s.length && s[j + 1] === s[j] + 1) j++
    out.push(i === j ? `${s[i] + 1}` : `${s[i] + 1}-${s[j] + 1}`)
    i = j + 1
  }
  return out.join(', ')
}

const A4: [number, number] = [595.28, 841.89]

/** Foto → PDF. Gambar digambar ulang (arah EXIF ikut benar, WebP/PNG jadi JPEG). */
export async function imagesToPdf(
  files: File[],
  pageSize: 'a4' | 'gambar',
  opts: { signal?: AbortSignal; onImage?: (i: number, total: number) => void },
): Promise<Uint8Array> {
  const out = await PDFDocument.create()
  for (const [i, file] of files.entries()) {
    opts.signal?.throwIfAborted()
    opts.onImage?.(i + 1, files.length)
    const bmp = await decodeImage(file)
    // Batasi sisi terpanjang 3000 px: tetap tajam untuk dicetak A4, ukuran PDF wajar.
    const scale = Math.min(1, 3000 / Math.max(bmp.width, bmp.height))
    const c = makeCanvas(bmp.width * scale, bmp.height * scale)
    const ctx = context2d(c)
    ctx.fillStyle = '#fff'
    ctx.fillRect(0, 0, c.width, c.height)
    ctx.drawImage(bmp, 0, 0, c.width, c.height)
    bmp.close()
    const img = await out.embedJpg(new Uint8Array(await (await canvasToBlob(c, 'image/jpeg', 0.9)).arrayBuffer()))
    const [iw, ih] = [c.width, c.height]
    c.width = c.height = 0
    if (pageSize === 'gambar') {
      // 150 DPI: ukuran halaman mengikuti foto.
      const [w, h] = [(iw * 72) / 150, (ih * 72) / 150]
      out.addPage([w, h]).drawImage(img, { x: 0, y: 0, width: w, height: h })
    } else {
      const [pw, ph] = iw > ih ? [A4[1], A4[0]] : A4
      const margin = 24
      const k = Math.min((pw - margin * 2) / iw, (ph - margin * 2) / ih)
      const [w, h] = [iw * k, ih * k]
      out.addPage([pw, ph]).drawImage(img, { x: (pw - w) / 2, y: (ph - h) / 2, width: w, height: h })
    }
  }
  return out.save({ useObjectStreams: true })
}

/** Setiap halaman PDF → JPEG. */
export async function pdfToImages(
  doc: PdfjsDoc,
  pages: number[],
  dpi: number,
  opts: { signal?: AbortSignal; onPage?: (i: number, total: number) => void },
): Promise<Uint8Array[]> {
  const out: Uint8Array[] = []
  for (const [i, p] of pages.entries()) {
    opts.signal?.throwIfAborted()
    opts.onPage?.(i + 1, pages.length)
    const { canvas } = await renderPage(doc, p + 1, { scale: dpi / 72 })
    out.push(new Uint8Array(await (await canvasToBlob(canvas, 'image/jpeg', 0.9)).arrayBuffer()))
    canvas.width = canvas.height = 0
  }
  return out
}

/**
 * Titik pada tampilan halaman (0–1, dari kiri atas, sesudah diputar) → koordinat PDF halaman asli
 * (titik, dari kiri bawah). W,H = ukuran halaman sebelum diputar; rotation searah jarum jam.
 */
export function viewToPdf(rotation: number, W: number, H: number, vx: number, vy: number): [number, number] {
  switch (((rotation % 360) + 360) % 360) {
    case 90:
      return [vy * W, vx * H]
    case 180:
      return [(1 - vx) * W, vy * H]
    case 270:
      return [(1 - vy) * W, (1 - vx) * H]
    default:
      return [vx * W, (1 - vy) * H]
  }
}

/** Tempel gambar tanda tangan (PNG) di satu halaman. Posisi dalam pecahan tampilan halaman. */
export async function stampImage(
  doc: PDFDocument,
  pageIndex: number,
  png: Uint8Array,
  box: { x: number; y: number; w: number; h: number },
): Promise<Uint8Array> {
  const page = doc.getPage(pageIndex)
  const rot = page.getRotation().angle
  // shortcut: memakai MediaBox; PDF dengan CropBox bergeser bisa sedikit meleset posisinya.
  const { width: W, height: H } = page.getSize()
  const [vw, vh] = rot % 180 ? [H, W] : [W, H]
  const [x, y] = viewToPdf(rot, W, H, box.x, box.y + box.h) // sudut kiri-bawah tanda tangan
  const img = await doc.embedPng(png)
  page.drawImage(img, { x, y, width: box.w * vw, height: box.h * vh, rotate: degrees(rot) })
  return doc.save({ useObjectStreams: true })
}
