import { useEffect, useRef, useState, type PointerEvent as RPointerEvent } from 'react'
import { ChevronLeft, ChevronRight, Download, Eraser, Move, PenLine, Stamp } from 'lucide-react'
import type { PDFDocument } from 'pdf-lib'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Input, NativeSelect } from '@/components/ui/input'
import { ToolHeader, Step } from '@/components/ToolHeader'
import { FileDrop } from '@/components/FileDrop'
import { FileChip } from '@/components/FileChip'
import { JobProgress } from '@/components/JobProgress'
import { ErrorAlert } from '@/components/ErrorAlert'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { useJob } from '@/hooks/useJob'
import { stampImage } from '@/lib/pdfOps'
import { baseName } from '@/lib/format'
import { closePdf, loadPdf, openPdf, pageThumbUrl, pdfBlob, readPdfFile, type PdfjsDoc } from '@/lib/pdf'
import { canvasToBlob, context2d, makeCanvas } from '@/lib/image'
import { downloadBlob } from '@/lib/download'
import { cn } from '@/lib/utils'

// shortcut: memakai huruf tulisan tangan bawaan sistem (tampilannya beda tiap perangkat); bundel huruf OFL kalau perlu seragam.
const FONTS = [
  { label: 'Tulisan tangan', css: '"Segoe Script", "Snell Roundhand", "Brush Script MT", cursive' },
  { label: 'Kaligrafi', css: '"Apple Chancery", "Lucida Handwriting", "URW Chancery L", cursive' },
  { label: 'Miring rapi', css: 'italic 1em Georgia, "Times New Roman", serif' },
]
const COLORS = [
  { label: 'Hitam', value: '#111827' },
  { label: 'Biru', value: '#1d4ed8' },
]

type Sig = { url: string; png: Uint8Array; aspect: number }
type Box = { x: number; y: number; w: number }

/** Potong bagian transparan di sekeliling coretan. */
function trim(src: HTMLCanvasElement): HTMLCanvasElement | null {
  const { width: w, height: h } = src
  const data = context2d(src).getImageData(0, 0, w, h).data
  let [x0, y0, x1, y1] = [w, h, -1, -1]
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++)
      if (data[(y * w + x) * 4 + 3] > 8) {
        x0 = Math.min(x0, x)
        x1 = Math.max(x1, x)
        y0 = Math.min(y0, y)
        y1 = Math.max(y1, y)
      }
  if (x1 < 0) return null
  const pad = 4
  const out = makeCanvas(x1 - x0 + 1 + pad * 2, y1 - y0 + 1 + pad * 2)
  context2d(out).drawImage(src, x0 - pad, y0 - pad, out.width, out.height, 0, 0, out.width, out.height)
  return out
}

async function toSig(c: HTMLCanvasElement): Promise<Sig | null> {
  const t = trim(c)
  if (!t) return null
  const blob = await canvasToBlob(t, 'image/png')
  return { url: URL.createObjectURL(blob), png: new Uint8Array(await blob.arrayBuffer()), aspect: t.width / t.height }
}

function SignatureMaker({ onDone }: { onDone: (s: Sig) => void }) {
  const [tab, setTab] = useState<'gambar' | 'ketik'>('gambar')
  const [color, setColor] = useState(COLORS[0].value)
  const [name, setName] = useState('')
  const [font, setFont] = useState(FONTS[0].css)
  const [empty, setEmpty] = useState(true)
  const pad = useRef<HTMLCanvasElement>(null)
  const last = useRef<{ x: number; y: number } | null>(null)

  useEffect(() => {
    const c = pad.current
    if (!c) return
    const r = c.getBoundingClientRect()
    c.width = r.width * devicePixelRatio
    c.height = r.height * devicePixelRatio
    setEmpty(true)
  }, [tab])

  const point = (e: RPointerEvent<HTMLCanvasElement>) => {
    const r = e.currentTarget.getBoundingClientRect()
    return { x: (e.clientX - r.left) * devicePixelRatio, y: (e.clientY - r.top) * devicePixelRatio }
  }
  const draw = (e: RPointerEvent<HTMLCanvasElement>) => {
    if (!last.current || !pad.current) return
    const p = point(e)
    const ctx = context2d(pad.current)
    ctx.strokeStyle = color
    ctx.lineWidth = 2.6 * devicePixelRatio
    ctx.lineCap = ctx.lineJoin = 'round'
    ctx.beginPath()
    ctx.moveTo(last.current.x, last.current.y)
    ctx.lineTo(p.x, p.y)
    ctx.stroke()
    last.current = p
    setEmpty(false)
  }

  const typed = () => {
    const c = makeCanvas(1200, 240)
    const ctx = context2d(c)
    ctx.font = font.startsWith('italic') ? font.replace('1em', '110px') : `110px ${font}`
    ctx.fillStyle = color
    ctx.textBaseline = 'middle'
    ctx.fillText(name.trim(), 20, 120, 1160)
    return c
  }

  const use = async () => {
    const s = await toSig(tab === 'gambar' ? pad.current! : typed())
    if (s) onDone(s)
  }

  return (
    <div className="space-y-3">
      <div className="inline-flex rounded-lg bg-muted p-1" role="tablist">
        {(['gambar', 'ketik'] as const).map((t) => (
          <button
            key={t}
            role="tab"
            aria-selected={tab === t}
            onClick={() => setTab(t)}
            className={cn('rounded-md px-3 py-1.5 text-sm font-medium text-muted-foreground', tab === t && 'bg-background text-foreground shadow-sm')}
          >
            {t === 'gambar' ? 'Gambar' : 'Ketik nama'}
          </button>
        ))}
      </div>
      {tab === 'gambar' ? (
        <div>
          <canvas
            ref={pad}
            aria-label="Area tanda tangan: gambar dengan jari atau mouse"
            className="h-40 w-full touch-none rounded-lg border-2 border-dashed border-input bg-white"
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId)
              last.current = point(e)
            }}
            onPointerMove={draw}
            onPointerUp={() => (last.current = null)}
            onPointerCancel={() => (last.current = null)}
          />
          <div className="mt-1.5 flex items-center justify-between text-xs text-muted-foreground">
            <span>Gambar tanda tangan dengan jari atau mouse.</span>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                const c = pad.current!
                context2d(c).clearRect(0, 0, c.width, c.height)
                setEmpty(true)
              }}
            >
              <Eraser />
              Hapus
            </Button>
          </div>
        </div>
      ) : (
        <div className="space-y-2">
          <Input placeholder="Nama lengkap" value={name} onChange={(e) => setName(e.target.value)} aria-label="Nama untuk tanda tangan" />
          <NativeSelect value={font} onChange={(e) => setFont(e.target.value)} aria-label="Gaya tulisan" className="w-full">
            {FONTS.map((f) => (
              <option key={f.label} value={f.css}>
                {f.label}
              </option>
            ))}
          </NativeSelect>
          <div className="grid h-24 place-items-center overflow-hidden rounded-lg border bg-white px-3 text-4xl" style={{ font: font.startsWith('italic') ? font.replace('1em', '36px') : `36px ${font}`, color }}>
            {name || <span className="text-base text-zinc-400">Pratinjau</span>}
          </div>
        </div>
      )}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex gap-2" role="radiogroup" aria-label="Warna tinta">
          {COLORS.map((c) => (
            <button
              key={c.value}
              role="radio"
              aria-checked={color === c.value}
              aria-label={c.label}
              onClick={() => setColor(c.value)}
              className={cn('size-7 rounded-full border', color === c.value && 'ring-2 ring-primary ring-offset-2 ring-offset-background')}
              style={{ background: c.value }}
            />
          ))}
        </div>
        <Button onClick={use} disabled={tab === 'gambar' ? empty : !name.trim()}>
          <PenLine />
          Pakai tanda tangan ini
        </Button>
      </div>
    </div>
  )
}

export default function Sign() {
  const [file, setFile] = useState<File | null>(null)
  const [doc, setDoc] = useState<{ lib: PDFDocument; view: PdfjsDoc } | null>(null)
  const [page, setPage] = useState(1)
  const [pageUrl, setPageUrl] = useState<string>()
  const [sig, setSig] = useState<Sig | null>(null)
  const [box, setBox] = useState<Box>({ x: 0.55, y: 0.78, w: 0.3 })
  const [stamped, setStamped] = useState<Uint8Array | null>(null)
  const [viewAspect, setViewAspect] = useState(1 / 1.414)
  const area = useRef<HTMLDivElement>(null)
  const drag = useRef<{ px: number; py: number; box: Box } | null>(null)
  const job = useJob()

  useEffect(() => () => void (doc && closePdf(doc.view)), [doc])
  useEffect(() => () => void (pageUrl && URL.revokeObjectURL(pageUrl)), [pageUrl])
  useEffect(() => () => void (sig && URL.revokeObjectURL(sig.url)), [sig])

  useEffect(() => {
    if (!doc) return
    let stop = false
    pageThumbUrl(doc.view, page, 900).then((u) => (stop ? URL.revokeObjectURL(u) : setPageUrl(u)))
    return () => {
      stop = true
    }
  }, [doc, page])

  const open = (files: File[]) =>
    job.run(async (_s, progress) => {
      progress({ text: 'Membuka PDF…', percent: 30 })
      const bytes = await readPdfFile(files[0])
      setDoc({ lib: await loadPdf(bytes), view: await openPdf(bytes) })
      setFile(files[0])
      setPage(1)
    })

  const h = sig ? (box.w * viewAspect) / sig.aspect : 0

  const stamp = () =>
    job.run(async (_s, progress) => {
      if (!doc || !sig) return
      progress({ text: 'Menempel tanda tangan…', percent: 50 })
      const bytes = await stampImage(doc.lib, page - 1, sig.png, { ...box, h })
      // Tampilkan ulang dari PDF baru supaya tanda tangan yang sudah ditempel ikut terlihat.
      setDoc({ lib: doc.lib, view: await openPdf(bytes) })
      setStamped(bytes)
      setSig(null)
    })

  const onPointerDown = (e: RPointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId)
    drag.current = { px: e.clientX, py: e.clientY, box }
  }
  const onPointerMove = (e: RPointerEvent<HTMLDivElement>) => {
    const d = drag.current
    const r = area.current?.getBoundingClientRect()
    if (!d || !r) return
    const x = Math.min(1 - box.w, Math.max(0, d.box.x + (e.clientX - d.px) / r.width))
    const y = Math.min(1 - h, Math.max(0, d.box.y + (e.clientY - d.py) / r.height))
    setBox((b) => ({ ...b, x, y }))
  }

  const pages = doc?.view.numPages ?? 0

  return (
    <>
      <ToolHeader title="Tanda tangan PDF" desc="Gambar atau ketik tanda tangan, geser ke tempat yang tepat di halaman, lalu unduh PDF-nya." />
      {!doc || !file ? (
        <Card className="max-w-2xl p-5">
          {job.status ? <JobProgress status={job.status} onCancel={job.cancel} /> : <FileDrop accept={['application/pdf']} hint="Pilih satu PDF" onFiles={open} onError={job.setError} />}
          {job.error && (
            <div className="mt-4">
              <ErrorAlert message={job.error} />
            </div>
          )}
        </Card>
      ) : (
        <div className="grid gap-4 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] lg:items-start lg:gap-6">
          <Card className="lg:order-2">
            <CardContent className="space-y-4">
              <FileChip file={file} detail={`${pages} halaman`} />
              <div>
                <Step n={1} title="Buat tanda tangan" />
                <SignatureMaker
                  onDone={(s) => {
                    setSig(s)
                    setBox((b) => ({ ...b, y: Math.min(b.y, 0.9) }))
                  }}
                />
              </div>
              {sig && (
                <div>
                  <Step n={2} title="Atur posisi" />
                  <p className="mb-2 text-xs text-muted-foreground">Geser tanda tangan di halaman. Atur ukurannya di sini.</p>
                  <label className="flex items-center gap-3 text-sm">
                    Ukuran
                    <input type="range" min={8} max={70} value={Math.round(box.w * 100)} onChange={(e) => setBox((b) => ({ ...b, w: +e.target.value / 100, x: Math.min(b.x, 1 - +e.target.value / 100) }))} className="flex-1 accent-[hsl(var(--primary))]" aria-label="Ukuran tanda tangan" />
                  </label>
                  <Button className="mt-3 w-full" onClick={stamp} disabled={job.busy}>
                    <Stamp />
                    Tempel di halaman {page}
                  </Button>
                </div>
              )}
              {job.status && <JobProgress status={job.status} onCancel={job.cancel} />}
              <ErrorAlert message={job.error} />
              {stamped && (
                <Alert variant="success">
                  <AlertDescription className="space-y-2">
                    <p>Tanda tangan sudah ditempel. Anda bisa menambah lagi di halaman lain, lalu unduh.</p>
                    <Button onClick={() => downloadBlob(pdfBlob(stamped), `${baseName(file.name)}-ttd.pdf`)}>
                      <Download />
                      Unduh PDF bertanda tangan
                    </Button>
                  </AlertDescription>
                </Alert>
              )}
            </CardContent>
          </Card>

          <Card className="lg:order-1">
            <CardContent>
              <div className="mb-3 flex items-center justify-between">
                <Button variant="outline" size="icon-sm" aria-label="Halaman sebelumnya" disabled={page <= 1} onClick={() => setPage(page - 1)}>
                  <ChevronLeft />
                </Button>
                <span className="text-sm font-medium">
                  Halaman {page} dari {pages}
                </span>
                <Button variant="outline" size="icon-sm" aria-label="Halaman berikutnya" disabled={page >= pages} onClick={() => setPage(page + 1)}>
                  <ChevronRight />
                </Button>
              </div>
              <div
                ref={area}
                className="relative mx-auto select-none bg-white shadow ring-1 ring-black/10"
                // Seluruh halaman muat di layar (tinggi ≤ 78% layar) supaya bagian bawah tidak terpotong.
                style={{ width: `min(100%, 640px, calc(78vh * ${viewAspect}))` }}
              >
                {pageUrl && <img src={pageUrl} alt={`Halaman ${page}`} className="block w-full" draggable={false} onLoad={(e) => setViewAspect(e.currentTarget.naturalWidth / e.currentTarget.naturalHeight)} />}
                {sig && (
                  <div
                    role="button"
                    tabIndex={0}
                    aria-label="Tanda tangan: geser untuk memindah, atau pakai tombol panah"
                    className="absolute cursor-move touch-none outline-dashed outline-2 outline-primary/70"
                    style={{ left: `${box.x * 100}%`, top: `${box.y * 100}%`, width: `${box.w * 100}%`, height: `${h * 100}%` }}
                    onPointerDown={onPointerDown}
                    onPointerMove={onPointerMove}
                    onPointerUp={() => (drag.current = null)}
                    onKeyDown={(e) => {
                      const step = e.shiftKey ? 0.05 : 0.01
                      const dx = e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0
                      const dy = e.key === 'ArrowUp' ? -step : e.key === 'ArrowDown' ? step : 0
                      if (!dx && !dy) return
                      e.preventDefault()
                      setBox((b) => ({ ...b, x: Math.min(1 - b.w, Math.max(0, b.x + dx)), y: Math.min(1 - h, Math.max(0, b.y + dy)) }))
                    }}
                  >
                    <img src={sig.url} alt="" className="size-full" draggable={false} />
                    <span className="absolute -top-3 left-1/2 grid size-6 -translate-x-1/2 place-items-center rounded-full bg-primary text-primary-foreground shadow">
                      <Move className="size-3.5" />
                    </span>
                  </div>
                )}
              </div>
            </CardContent>
          </Card>
        </div>
      )}
    </>
  )
}
