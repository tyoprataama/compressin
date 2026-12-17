import { MSG, UserError } from './errors'
import { fitToTarget, type FitOptions } from './targetSize'

// Batas luas kanvas di Safari iOS (~16,7 juta piksel); di atas ini kanvas gagal diam-diam.
export const MAX_CANVAS_PIXELS = 16_000_000

export async function decodeImage(blob: Blob): Promise<ImageBitmap> {
  try {
    return await createImageBitmap(blob, { imageOrientation: 'from-image' })
  } catch {
    throw new UserError(MSG.brokenImage)
  }
}

export function makeCanvas(w: number, h: number): HTMLCanvasElement {
  const c = document.createElement('canvas')
  c.width = Math.max(1, Math.round(w))
  c.height = Math.max(1, Math.round(h))
  return c
}

export function context2d(c: HTMLCanvasElement): CanvasRenderingContext2D {
  // Kanvas CPU: menyimpan ke JPEG jauh lebih cepat daripada kanvas GPU (yang harus menyalin balik dari kartu grafis).
  const ctx = c.getContext('2d', { willReadFrequently: true })
  if (!ctx) throw new UserError(MSG.memory)
  ctx.imageSmoothingEnabled = true
  ctx.imageSmoothingQuality = 'high'
  return ctx
}

export function canvasToBlob(c: HTMLCanvasElement, type: string, quality?: number): Promise<Blob> {
  return new Promise((resolve, reject) =>
    c.toBlob((b) => (b ? resolve(b) : reject(new UserError(MSG.memory))), type, quality),
  )
}

/** Gambar ulang di skala tertentu; latar putih untuk JPEG karena JPEG tidak punya transparansi. */
export function drawScaled(src: ImageBitmap, scale: number, background?: string): HTMLCanvasElement {
  const c = makeCanvas(src.width * scale, src.height * scale)
  const ctx = context2d(c)
  if (background) {
    ctx.fillStyle = background
    ctx.fillRect(0, 0, c.width, c.height)
  }
  ctx.drawImage(src, 0, 0, c.width, c.height)
  return c
}

let webpOk: boolean | undefined
function canEncodeWebp(): boolean {
  webpOk ??= makeCanvas(1, 1).toDataURL('image/webp').startsWith('data:image/webp')
  return webpOk
}

export type ImageOut = { blob: Blob; width: number; height: number }

/** Encoder untuk fitToTarget: gambar di skala tertentu lalu simpan JPEG/WebP di kualitas tertentu. */
export function imageEncoder(bmp: ImageBitmap, type: 'image/jpeg' | 'image/webp') {
  return async ({ quality, scale }: { quality: number; scale: number }) => {
    const c = drawScaled(bmp, scale, type === 'image/jpeg' ? '#ffffff' : undefined)
    const blob = await canvasToBlob(c, type, quality)
    const out = { blob, width: c.width, height: c.height }
    c.width = c.height = 0 // lepas memori kanvas segera
    return { size: blob.size, value: out }
  }
}

export async function compressImageToTarget(file: File, target: number, opts: Pick<FitOptions, 'signal' | 'onTry'>) {
  const bmp = await decodeImage(file)
  try {
    const type = file.type === 'image/webp' && canEncodeWebp() ? 'image/webp' : 'image/jpeg'
    const startScale = Math.min(1, Math.sqrt(MAX_CANVAS_PIXELS / (bmp.width * bmp.height)))
    // Jangan kecilkan di bawah ±64 px di sisi terpendek.
    const minScale = Math.min(startScale, 64 / Math.min(bmp.width, bmp.height))
    const result = await fitToTarget(imageEncoder(bmp, type), target, { ...opts, startScale, minScale })
    return { result, type, original: { width: bmp.width, height: bmp.height } }
  } finally {
    bmp.close()
  }
}
