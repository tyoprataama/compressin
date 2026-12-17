import type { InferenceSession } from 'onnxruntime-web/wasm'
import { context2d, makeCanvas } from './image'
import { refineMatte } from './matting'

const BASE = import.meta.env.BASE_URL
type Ort = typeof import('onnxruntime-web/wasm')
let loading: Promise<{ ort: Ort; session: InferenceSession }> | null = null

/** Muat MODNet sekali saja; mesin (wasm dibundel Vite) & model disajikan dari app sendiri (bukan CDN). */
function getModel() {
  loading ??= (async () => {
    const ort = await import('onnxruntime-web/wasm')
    ort.env.wasm.numThreads = 1 // GitHub Pages tidak bisa "cross-origin isolated", jadi satu utas saja
    const session = await ort.InferenceSession.create(`${BASE}models/modnet_quantized.onnx`, { executionProviders: ['wasm'] })
    return { ort, session }
  })().catch((e) => {
    loading = null // boleh dicoba lagi
    throw e
  })
  return loading
}

/** Hasil hapus latar: warna (latar lama sudah dibersihkan di tepi) + masker transparansi. Bisa diubah dengan kuas. */
export type Matte = { fg: HTMLCanvasElement; mask: HTMLCanvasElement }

const r32 = (v: number) => Math.max(32, Math.round(v / 32) * 32)
const pixels = (c: HTMLCanvasElement) => context2d(c).getImageData(0, 0, c.width, c.height)

export async function removeBackground(
  src: HTMLCanvasElement,
  signal?: AbortSignal,
  onStage?: (s: 'load' | 'run' | 'refine') => void,
  detail = 1024, // sisi terpanjang saat merapikan tepi; makin besar makin tajam, makin lama
): Promise<Matte> {
  onStage?.('load')
  const { ort, session } = await getModel()
  signal?.throwIfAborted()

  // 1. AI: sisi pendek 512 px, kelipatan 32 (sesuai pelatihan MODNet).
  onStage?.('run')
  const s = Math.min(512 / Math.min(src.width, src.height), 1024 / Math.max(src.width, src.height))
  const [W, H] = [r32(src.width * s), r32(src.height * s)]
  const inp = makeCanvas(W, H)
  context2d(inp).drawImage(src, 0, 0, W, H)
  const px = pixels(inp).data
  const t = new Float32Array(3 * W * H)
  for (let i = 0; i < W * H; i++) for (let k = 0; k < 3; k++) t[k * W * H + i] = px[i * 4 + k] / 127.5 - 1
  const out = await session.run({ [session.inputNames[0]]: new ort.Tensor('float32', t, [1, 3, H, W]) })
  const m = out[session.outputNames[0]].data as Float32Array
  const mc = makeCanvas(W, H)
  const md = new ImageData(W, H)
  for (let i = 0; i < W * H; i++) md.data[i * 4 + 3] = Math.round(Math.min(1, Math.max(0, m[i])) * 255)
  context2d(mc).putImageData(md, 0, 0)
  signal?.throwIfAborted()

  // 2. Rapikan tepi dengan warna foto, di resolusi ≤ `detail` px.
  onStage?.('refine')
  const k = Math.min(1, detail / Math.max(src.width, src.height))
  const [pw, ph] = [Math.round(src.width * k), Math.round(src.height * k)]
  const pc = makeCanvas(pw, ph)
  context2d(pc).drawImage(src, 0, 0, pw, ph)
  const pm = makeCanvas(pw, ph)
  context2d(pm).drawImage(mc, 0, 0, pw, ph)
  const [ip, mp] = [pixels(pc).data, pixels(pm).data]
  const I = new Float32Array(pw * ph * 3)
  const p = new Float32Array(pw * ph)
  for (let i = 0; i < pw * ph; i++) {
    for (let c = 0; c < 3; c++) I[i * 3 + c] = ip[i * 4 + c] / 255
    p[i] = mp[i * 4 + 3] / 255
  }
  const band = Math.max(4, Math.round(Math.max(pw, ph) * 0.012))
  const { alpha, fg } = refineMatte(I, p, pw, ph, band)
  signal?.throwIfAborted()

  const maskP = new ImageData(pw, ph)
  const fgP = new ImageData(pw, ph) // alfa 255 = warna piksel ini sudah dibersihkan
  for (let i = 0; i < pw * ph; i++) {
    maskP.data.set([255, 255, 255, Math.round(alpha[i] * 255)], i * 4)
    const changed = Math.abs(fg[i * 3] - I[i * 3]) + Math.abs(fg[i * 3 + 1] - I[i * 3 + 1]) + Math.abs(fg[i * 3 + 2] - I[i * 3 + 2]) > 1.5 / 255
    fgP.data.set([fg[i * 3] * 255, fg[i * 3 + 1] * 255, fg[i * 3 + 2] * 255, changed ? 255 : 0], i * 4)
  }
  context2d(pm).putImageData(maskP, 0, 0)
  context2d(pc).putImageData(fgP, 0, 0)

  // 3. Kembali ke ukuran foto kerja: piksel asli (tajam), kecuali tepi yang warnanya sudah dibersihkan.
  const mask = makeCanvas(src.width, src.height)
  context2d(mask).drawImage(pm, 0, 0, src.width, src.height)
  const edge = makeCanvas(src.width, src.height)
  context2d(edge).drawImage(pc, 0, 0, src.width, src.height)
  const fgW = makeCanvas(src.width, src.height)
  const fctx = context2d(fgW)
  fctx.drawImage(src, 0, 0)
  const [od, ed] = [pixels(fgW), pixels(edge).data]
  for (let i = 0; i < src.width * src.height; i++) {
    const t = ed[i * 4 + 3] / 255 // 0 = pakai piksel asli; nilai antara muncul saat diperbesar → transisi halus
    if (t > 0) for (let c = 0; c < 3; c++) od.data[i * 4 + c] = (1 - t) * od.data[i * 4 + c] + t * ed[i * 4 + c]
  }
  fctx.putImageData(od, 0, 0)
  edge.width = edge.height = 0
  return { fg: fgW, mask }
}

/** Gabungkan warna + masker jadi gambar berlatar transparan (seukuran `target`). */
export function composeCutout(m: Matte, target = makeCanvas(m.fg.width, m.fg.height)): HTMLCanvasElement {
  const ctx = context2d(target)
  ctx.save()
  ctx.clearRect(0, 0, target.width, target.height)
  ctx.drawImage(m.mask, 0, 0, target.width, target.height)
  ctx.globalCompositeOperation = 'source-in'
  ctx.drawImage(m.fg, 0, 0, target.width, target.height)
  ctx.restore()
  return target
}
