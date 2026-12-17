import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs'
import workerUrl from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url'
import { PDFDocument } from 'pdf-lib'
import { MSG, UserError } from './errors'
import { canvasToBlob, context2d, makeCanvas } from './image'

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl

const VENDOR = `${import.meta.env.BASE_URL}vendor/pdfjs/`

export type PdfjsDoc = pdfjs.PDFDocumentProxy

/** Buka PDF untuk ditampilkan (pdf.js). Data disalin karena pdf.js memindahkan buffer ke worker. */
export async function openPdf(bytes: Uint8Array): Promise<PdfjsDoc> {
  const task = pdfjs.getDocument({
    data: bytes.slice(),
    wasmUrl: `${VENDOR}wasm/`,
    standardFontDataUrl: `${VENDOR}standard_fonts/`,
    iccUrl: `${VENDOR}iccs/`,
    // shortcut: cMaps (huruf Asia Timur) tidak ikut dibundel; tambahkan kalau perlu PDF berbahasa CJK.
    enableXfa: false,
  })
  try {
    return await task.promise
  } catch (e) {
    if ((e as Error)?.name === 'PasswordException') throw new UserError(MSG.encrypted)
    throw new UserError(MSG.brokenPdf)
  }
}

/** Buka PDF untuk diubah (pdf-lib). */
export async function loadPdf(bytes: Uint8Array): Promise<PDFDocument> {
  try {
    return await PDFDocument.load(bytes, { updateMetadata: false })
  } catch (e) {
    if (/encrypt/i.test((e as Error)?.message ?? '')) throw new UserError(MSG.encrypted)
    throw new UserError(MSG.brokenPdf)
  }
}

export async function readPdfFile(file: File): Promise<Uint8Array> {
  const bytes = new Uint8Array(await file.arrayBuffer())
  // Header %PDF- boleh muncul di 1 KB pertama.
  const head = new TextDecoder('latin1').decode(bytes.subarray(0, 1024))
  if (!head.includes('%PDF-')) throw new UserError(MSG.brokenPdf)
  return bytes
}

/** Render satu halaman (nomor mulai 1) ke kanvas dengan lebar maksimum tertentu atau skala tertentu. */
export async function renderPage(doc: PdfjsDoc, pageNo: number, opts: { maxWidth?: number; scale?: number; rotation?: number }) {
  const page = await doc.getPage(pageNo)
  const rotation = (page.rotate + (opts.rotation ?? 0)) % 360
  const base = page.getViewport({ scale: 1, rotation })
  const scale = opts.scale ?? Math.min(2, (opts.maxWidth ?? 200) / base.width)
  const viewport = page.getViewport({ scale, rotation })
  const canvas = makeCanvas(viewport.width, viewport.height)
  const ctx = context2d(canvas)
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  await page.render({ canvas, canvasContext: ctx, viewport }).promise
  page.cleanup()
  return { canvas, widthPt: base.width, heightPt: base.height }
}

export async function pageThumbUrl(doc: PdfjsDoc, pageNo: number, maxWidth = 220): Promise<string> {
  const { canvas } = await renderPage(doc, pageNo, { maxWidth })
  const blob = await canvasToBlob(canvas, 'image/jpeg', 0.8)
  canvas.width = canvas.height = 0
  return URL.createObjectURL(blob)
}

export const pdfBlob = (bytes: Uint8Array) => new Blob([bytes as BlobPart], { type: 'application/pdf' })

/** Tutup dokumen pdf.js dan lepaskan memori di worker. */
export const closePdf = (doc: PdfjsDoc) => doc.loadingTask.destroy()
