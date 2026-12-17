import { PDFArray, PDFDict, PDFDocument, PDFName, PDFNumber, PDFRawStream, type PDFRef } from 'pdf-lib'
import { canvasToBlob, drawScaled } from './image'
import { closePdf, loadPdf, openPdf, renderPage } from './pdf'
import { fitToTarget, type FitOptions, type FitResult } from './targetSize'

const N = (s: string) => PDFName.of(s)

type PdfImage = { ref: PDFRef; original: PDFRawStream; bitmap: ImageBitmap }

function filterName(dict: PDFDict): string | undefined {
  const f = dict.lookup(N('Filter'))
  if (f instanceof PDFName) return f.decodeText()
  if (f instanceof PDFArray && f.size() === 1) return (f.lookup(0) as PDFName).decodeText()
  return undefined
}

async function inflate(data: Uint8Array): Promise<Uint8Array> {
  const stream = new Blob([data as BlobPart]).stream().pipeThrough(new DecompressionStream('deflate'))
  return new Uint8Array(await new Response(stream).arrayBuffer())
}

/** Ambil gambar di dalam PDF yang aman dikompres ulang ke JPEG (JPEG biasa, atau piksel RGB/abu-abu 8-bit). */
async function collectImages(doc: PDFDocument): Promise<PdfImage[]> {
  const out: PdfImage[] = []
  for (const [ref, obj] of doc.context.enumerateIndirectObjects()) {
    if (!(obj instanceof PDFRawStream)) continue
    const d = obj.dict
    if (d.lookup(N('Subtype')) !== N('Image') || d.lookup(N('ImageMask'))) continue
    // Decode/Mask berarti warna punya makna khusus; kompres ulang bisa merusaknya.
    if (d.has(N('Decode')) || d.lookup(N('Mask')) instanceof PDFArray) continue
    const w = (d.lookup(N('Width')) as PDFNumber | undefined)?.asNumber() ?? 0
    const h = (d.lookup(N('Height')) as PDFNumber | undefined)?.asNumber() ?? 0
    if (w * h < 128 * 128 || obj.contents.length < 16_000) continue

    const filter = filterName(d)
    const cs = d.lookup(N('ColorSpace'))
    try {
      if (filter === 'DCTDecode') {
        const ok =
          cs instanceof PDFName
            ? ['DeviceRGB', 'DeviceGray', 'DeviceCMYK'].includes(cs.decodeText())
            : cs instanceof PDFArray && cs.lookup(0) === N('ICCBased')
        if (!ok) continue
        out.push({ ref, original: obj, bitmap: await createImageBitmap(new Blob([obj.contents as BlobPart], { type: 'image/jpeg' })) })
      } else if (filter === 'FlateDecode' && !d.has(N('DecodeParms')) && (d.lookup(N('BitsPerComponent')) as PDFNumber)?.asNumber() === 8) {
        const channels = cs === N('DeviceRGB') ? 3 : cs === N('DeviceGray') ? 1 : 0
        if (!channels) continue
        const raw = await inflate(obj.contents)
        if (raw.length < w * h * channels) continue
        const rgba = new Uint8ClampedArray(w * h * 4)
        for (let i = 0, j = 0; i < w * h; i++, j += channels) {
          rgba[i * 4] = raw[j]
          rgba[i * 4 + 1] = raw[j + (channels === 3 ? 1 : 0)]
          rgba[i * 4 + 2] = raw[j + (channels === 3 ? 2 : 0)]
          rgba[i * 4 + 3] = 255
        }
        out.push({ ref, original: obj, bitmap: await createImageBitmap(new ImageData(rgba, w, h)) })
      }
    } catch {
      // Gambar yang tidak bisa dibaca browser dibiarkan apa adanya.
    }
  }
  return out
}

export type PdfCompressResult = FitResult<Uint8Array> & { imageCount: number }

/** Kompres ulang gambar di dalam PDF sampai ukuran ≤ target; teks dan vektor tidak disentuh. */
export async function compressPdfToTarget(
  bytes: Uint8Array,
  target: number,
  opts: Pick<FitOptions, 'signal' | 'onTry'>,
): Promise<PdfCompressResult> {
  const doc = await loadPdf(bytes)
  const images = await collectImages(doc)
  try {
    const encode = async ({ quality, scale }: { quality: number; scale: number }) => {
      for (const img of images) {
        opts.signal?.throwIfAborted()
        const c = drawScaled(img.bitmap, scale, '#ffffff')
        const jpeg = new Uint8Array(await (await canvasToBlob(c, 'image/jpeg', quality)).arrayBuffer())
        const [w, h] = [c.width, c.height]
        c.width = c.height = 0
        if (jpeg.length >= img.original.contents.length) {
          doc.context.assign(img.ref, img.original)
          continue
        }
        const dict = img.original.dict.clone(doc.context)
        for (const k of ['DecodeParms', 'Length', 'Filter', 'ColorSpace', 'BitsPerComponent', 'Width', 'Height']) dict.delete(N(k))
        dict.set(N('Filter'), N('DCTDecode'))
        dict.set(N('ColorSpace'), N('DeviceRGB'))
        dict.set(N('BitsPerComponent'), PDFNumber.of(8))
        dict.set(N('Width'), PDFNumber.of(w))
        dict.set(N('Height'), PDFNumber.of(h))
        doc.context.assign(img.ref, PDFRawStream.of(dict, jpeg))
      }
      const out = await doc.save({ useObjectStreams: true, addDefaultPage: false })
      return { size: out.length, value: out }
    }
    // Tanpa gambar, kualitas/skala tidak berpengaruh: cukup satu kali simpan ulang.
    const result = await fitToTarget(encode, target, {
      ...opts,
      minQuality: 0.35,
      maxQuality: 0.85,
      minScale: images.length ? 0.1 : 1,
      qualitySteps: images.length ? 5 : 0,
    })
    return { ...result, imageCount: images.length }
  } finally {
    images.forEach((i) => i.bitmap.close())
  }
}

/**
 * "Paksa": setiap halaman dijadikan gambar JPEG lalu disusun jadi PDF baru.
 * Ukuran bisa jauh lebih kecil, tapi teks tidak bisa diblok/dicari lagi.
 */
export async function rasterizePdfToTarget(
  bytes: Uint8Array,
  target: number,
  opts: { signal?: AbortSignal; onPage?: (page: number, total: number, round: number) => void },
): Promise<FitResult<Uint8Array>> {
  // Kualitas yang dicoba, dari terbaik. Tiap halaman cukup digambar sekali per resolusi,
  // lalu disimpan di semua kualitas ini (menyimpan JPEG jauh lebih cepat daripada menggambar halaman).
  const QUALITIES = [0.8, 0.7, 0.6, 0.5, 0.4, 0.3]
  const MIN_SCALE = 0.2
  const src = await openPdf(bytes)
  try {
    const build = async (pages: { jpeg: Uint8Array; w: number; h: number }[]) => {
      const out = await PDFDocument.create()
      for (const pg of pages) {
        const img = await out.embedJpg(pg.jpeg)
        out.addPage([pg.w, pg.h]).drawImage(img, { x: 0, y: 0, width: pg.w, height: pg.h })
      }
      return out.save({ useObjectStreams: true })
    }

    let scale = 1
    let tries = 0
    for (let round = 1; ; round++) {
      const perQuality = QUALITIES.map(() => [] as { jpeg: Uint8Array; w: number; h: number }[])
      for (let p = 1; p <= src.numPages; p++) {
        opts.signal?.throwIfAborted()
        opts.onPage?.(p, src.numPages, round)
        // Skala 1 = 150 DPI, cukup tajam untuk dokumen.
        const { canvas, widthPt, heightPt } = await renderPage(src, p, { scale: (150 / 72) * scale })
        for (const [i, q] of QUALITIES.entries()) {
          const jpeg = new Uint8Array(await (await canvasToBlob(canvas, 'image/jpeg', q)).arrayBuffer())
          perQuality[i].push({ jpeg, w: widthPt, h: heightPt })
        }
        canvas.width = canvas.height = 0
      }
      const total = (i: number) => perQuality[i].reduce((s, pg) => s + pg.jpeg.length, 0)
      for (const [i, quality] of QUALITIES.entries()) {
        if (total(i) > target) continue // pasti kebesaran, tidak perlu disusun
        tries++
        const pdf = await build(perQuality[i])
        if (pdf.length <= target) return { ok: true, best: { size: pdf.length, value: pdf, quality, scale }, tries }
      }
      const lowest = QUALITIES.length - 1
      if (scale <= MIN_SCALE) {
        const pdf = await build(perQuality[lowest])
        return { ok: false, smallest: { size: pdf.length, value: pdf, quality: QUALITIES[lowest], scale }, tries: tries + 1 }
      }
      scale = Math.max(MIN_SCALE, Math.min(scale * 0.85, scale * Math.sqrt(target / total(lowest)) * 0.9))
    }
  } finally {
    await closePdf(src)
  }
}
