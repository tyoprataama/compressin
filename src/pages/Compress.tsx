import { useEffect, useState } from 'react'
import { ArrowRight, Check, Download, Shrink, TriangleAlert } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { ToolHeader, Step } from '@/components/ToolHeader'
import { FileDrop, fileKind } from '@/components/FileDrop'
import { FileChip } from '@/components/FileChip'
import { JobProgress } from '@/components/JobProgress'
import { ErrorAlert } from '@/components/ErrorAlert'
import { TargetPicker, loadTarget, targetLabel, toBytes, type Target } from '@/components/TargetPicker'
import { Zoom } from '@/components/Zoom'
import { useJob, type JobStatus } from '@/hooks/useJob'
import { baseName, formatBytes } from '@/lib/format'
import { compressImageToTarget, decodeImage } from '@/lib/image'
import { compressPdfToTarget, rasterizePdfToTarget } from '@/lib/compressPdf'
import { closePdf, openPdf, pageThumbUrl, pdfBlob, readPdfFile } from '@/lib/pdf'
import { downloadBlob } from '@/lib/download'
import { toMessage } from '@/lib/errors'
import type { Attempt } from '@/lib/targetSize'

const ACCEPT = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf']

type Done = { blob: Blob; name: string; preview: string; detail: string; note?: string }
/** PDF yang target-nya tidak tercapai: simpan hasil terkecil dan tawarkan "Paksa". */
type Stuck = { smallest: Blob; forced: boolean; hasImages: boolean }

const tryText = (n: number, a: Attempt) =>
  `Mencoba kualitas ${Math.round(a.quality * 100)}%${a.scale < 0.999 ? ` · resolusi ${Math.round(a.scale * 100)}%` : ''} (percobaan ${n})`
const tryPercent = (n: number) => Math.min(95, 5 + n * 9)

async function pdfPreview(bytes: Uint8Array) {
  const doc = await openPdf(bytes)
  try {
    return await pageThumbUrl(doc, 1, 700)
  } finally {
    await closePdf(doc)
  }
}

export default function Compress() {
  const [file, setFile] = useState<File | null>(null)
  const [origPreview, setOrigPreview] = useState<string>()
  const [origDetail, setOrigDetail] = useState('')
  const [target, setTarget] = useState<Target>(loadTarget)
  const [done, setDone] = useState<Done | null>(null)
  const [stuck, setStuck] = useState<Stuck | null>(null)
  const [zoom, setZoom] = useState<{ src: string; label: string } | null>(null)
  const job = useJob()
  const isPdf = file ? fileKind(file) === 'application/pdf' : false

  // Lepas URL pratinjau lama supaya memori tidak menumpuk.
  useEffect(() => () => void (origPreview && URL.revokeObjectURL(origPreview)), [origPreview])
  useEffect(() => () => void (done && URL.revokeObjectURL(done.preview)), [done])

  const reset = () => {
    job.cancel()
    setDone(null)
    setStuck(null)
    job.setError(null)
  }

  const pick = async (f: File) => {
    reset()
    setFile(f)
    setOrigPreview(undefined)
    setOrigDetail('')
    try {
      if (fileKind(f) === 'application/pdf') {
        const doc = await openPdf(await readPdfFile(f))
        setOrigDetail(`${doc.numPages} halaman`)
        setOrigPreview(await pageThumbUrl(doc, 1, 700))
        await closePdf(doc)
      } else {
        const bmp = await decodeImage(f)
        setOrigDetail(`${bmp.width}×${bmp.height} px`)
        bmp.close()
        setOrigPreview(URL.createObjectURL(f))
      }
    } catch (e) {
      setFile(null)
      job.setError(toMessage(e))
    }
  }

  const compress = () =>
    job.run(async (signal, progress) => {
      if (!file) return
      setDone(null)
      setStuck(null)
      const limit = toBytes(target)
      const onTry = (n: number, a: Attempt) => progress({ text: tryText(n, a), percent: tryPercent(n) })

      if (file.size <= limit) {
        setDone({
          blob: file,
          name: file.name,
          preview: URL.createObjectURL(file),
          detail: 'tidak diubah',
          note: `File sudah di bawah ${targetLabel(target)}, jadi tidak perlu dikompres.`,
        })
        return
      }

      if (isPdf) {
        const r = await compressPdfToTarget(await readPdfFile(file), limit, { signal, onTry })
        if (!r.ok) return setStuck({ smallest: pdfBlob(r.smallest.value), forced: false, hasImages: r.imageCount > 0 })
        progress({ text: 'Membuat pratinjau…', percent: 97 })
        setDone({
          blob: pdfBlob(r.best.value),
          name: `${baseName(file.name)}-kompres.pdf`,
          preview: await pdfPreview(r.best.value),
          detail: r.imageCount ? `${r.imageCount} gambar dikompres` : 'disimpan ulang',
        })
        return
      }

      const { result: r, type, original } = await compressImageToTarget(file, limit, { signal, onTry })
      if (!r.ok) {
        job.setError(`Target ${targetLabel(target)} terlalu kecil untuk gambar ini. Paling kecil bisa ${formatBytes(r.smallest.size)}.`)
        return
      }
      const { blob, width, height } = r.best.value
      setDone({
        blob,
        name: `${baseName(file.name)}-kompres.${type === 'image/webp' ? 'webp' : 'jpg'}`,
        preview: URL.createObjectURL(blob),
        detail: `${width}×${height} · kualitas ${Math.round(r.best.quality * 100)}%`,
        note:
          (width !== original.width ? 'Resolusi dikurangi karena menurunkan kualitas saja belum cukup. ' : '') +
          (fileKind(file) === 'image/png' ? 'PNG disimpan sebagai JPG agar bisa sekecil ini (bagian transparan menjadi putih). ' : ''),
      })
    })

  const force = () =>
    job.run(async (signal, progress) => {
      if (!file) return
      const r = await rasterizePdfToTarget(await readPdfFile(file), toBytes(target), {
        signal,
        onPage: (p, total, round) =>
          progress({
            text: `Mengubah halaman jadi gambar · halaman ${p} dari ${total}${round > 1 ? ` (putaran ${round}, resolusi diturunkan)` : ''}`,
            percent: Math.min(95, ((round - 1) * 30 + (p / total) * 30) % 96),
          }),
      })
      if (!r.ok) return setStuck({ smallest: pdfBlob(r.smallest.value), forced: true, hasImages: true })
      setStuck(null)
      setDone({
        blob: pdfBlob(r.best.value),
        name: `${baseName(file.name)}-kompres.pdf`,
        preview: await pdfPreview(r.best.value),
        detail: 'halaman jadi gambar',
        note: 'Setiap halaman sudah diubah menjadi gambar: teks tidak bisa diblok, dicari, atau disalin lagi.',
      })
    })

  const clear = () => {
    reset()
    setFile(null)
  }

  return (
    <>
      <ToolHeader title="Kompres ke ukuran target" desc="Pilih batas ukuran yang diminta (mis. formulir lamaran 500 KB). Hasil dijamin tidak melebihi target." />
      <div className="grid gap-4 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:items-start lg:gap-6">
        <Card>
          <CardContent>
            <Step n={1} title="Pilih file" />
            {file ? (
              <FileChip file={file} thumb={isPdf ? undefined : origPreview} detail={origDetail} onRemove={clear} />
            ) : (
              <FileDrop accept={ACCEPT} hint="JPG, PNG, WebP, atau PDF" onFiles={([f]) => pick(f)} onError={job.setError} />
            )}

            <div className="my-5 h-px bg-border" />
            <Step n={2} title="Target ukuran maksimal" />
            <TargetPicker
              value={target}
              disabled={job.busy}
              onChange={(t) => {
                setTarget(t)
                setDone(null)
                setStuck(null)
              }}
            />

            <div className="my-5 h-px bg-border" />
            {job.status ? (
              <JobProgress status={job.status} onCancel={job.cancel} />
            ) : (
              <Button size="lg" className="w-full" disabled={!file} onClick={compress}>
                <Shrink />
                Kompres sekarang
              </Button>
            )}
            {job.error && (
              <div className="mt-4">
                <ErrorAlert message={job.error} />
              </div>
            )}
          </CardContent>
        </Card>

        <div className="space-y-4">
          {done && file && <Result done={done} file={file} origPreview={origPreview} origDetail={origDetail} target={target} onZoom={setZoom} onAgain={clear} />}
          {stuck && file && !job.busy && <StuckPdf stuck={stuck} file={file} target={target} onForce={force} />}
          {!done && (!stuck || job.busy) && <Placeholder status={job.status} />}
        </div>
      </div>
      {zoom && <Zoom {...zoom} onClose={() => setZoom(null)} />}
    </>
  )
}

function Placeholder({ status }: { status: JobStatus | null }) {
  return (
    <Card className="hidden border-dashed shadow-none lg:block">
      <CardContent className="grid min-h-[280px] place-items-center text-center text-sm text-muted-foreground">
        {status ? 'Sedang memproses di perangkat Anda…' : 'Hasil dan pratinjau akan muncul di sini.'}
      </CardContent>
    </Card>
  )
}

type ResultProps = {
  done: Done
  file: File
  origPreview?: string
  origDetail: string
  target: Target
  onZoom: (z: { src: string; label: string }) => void
  onAgain: () => void
}

function Result({ done, file, origPreview, origDetail, target, onZoom, onAgain }: ResultProps) {
  const saved = Math.round((1 - done.blob.size / file.size) * 100)
  const figures = [
    { src: origPreview, label: 'Asli', info: `${formatBytes(file.size)} · ${origDetail}` },
    { src: done.preview, label: 'Hasil', info: `${formatBytes(done.blob.size)} · ${done.detail}` },
  ]
  return (
    <Card>
      <CardContent>
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <Step n={3} title="Hasil" />
          <Badge variant="success" className="-mt-3">
            <Check />
            Di bawah target {targetLabel(target)}
          </Badge>
        </div>
        <div className="flex flex-wrap items-center gap-2.5 text-[22px] font-bold tracking-tight md:text-[28px]">
          <span className="font-semibold text-muted-foreground">Asli {formatBytes(file.size)}</span>
          <ArrowRight className="size-5 text-muted-foreground" />
          <span>{formatBytes(done.blob.size)}</span>
          {saved > 0 && (
            <Badge variant="success" className="text-xs">
              −{saved}%
            </Badge>
          )}
        </div>
        <div className="mt-4 grid grid-cols-2 gap-2.5">
          {figures.map((f) => (
            <figure key={f.label}>
              <button
                type="button"
                className="block aspect-[4/3] w-full overflow-hidden rounded-lg border bg-muted"
                onClick={() => f.src && onZoom({ src: f.src, label: `${f.label} · ${f.info}` })}
                aria-label={`Perbesar gambar ${f.label.toLowerCase()}`}
              >
                {f.src && <img src={f.src} alt={f.label} className="size-full object-contain" />}
              </button>
              <figcaption className="mt-1.5 text-xs text-muted-foreground">
                <b className="font-semibold text-foreground">{f.label}</b> · {f.info}
              </figcaption>
            </figure>
          ))}
        </div>
        <p className="mt-3 text-xs text-muted-foreground">{done.note}Ketuk gambar untuk memperbesar dan membandingkan detail.</p>
        <div className="mt-4 flex flex-wrap gap-2">
          <Button onClick={() => downloadBlob(done.blob, done.name)}>
            <Download />
            Unduh ({formatBytes(done.blob.size)})
          </Button>
          <Button variant="outline" onClick={onAgain}>
            Kompres file lain
          </Button>
        </div>
      </CardContent>
    </Card>
  )
}

function StuckPdf({ stuck, file, target, onForce }: { stuck: Stuck; file: File; target: Target; onForce: () => void }) {
  const size = formatBytes(stuck.smallest.size)
  return (
    <Alert variant="warning">
      <TriangleAlert />
      <AlertTitle className="text-warning">Target {targetLabel(target)} tidak tercapai</AlertTitle>
      <AlertDescription>
        {stuck.forced ? (
          <p>
            Bahkan setelah halaman dijadikan gambar, <b>paling kecil bisa {size}</b>. Coba target yang lebih besar, atau pisah PDF jadi beberapa file.
          </p>
        ) : (
          <p>
            Dengan teks tetap utuh, <b>paling kecil bisa {size}</b>.{' '}
            {stuck.hasImages ? 'Gambar di dalamnya sudah dikompres semaksimal mungkin.' : 'PDF ini hampir seluruhnya teks, jadi tidak ada gambar yang bisa dikecilkan.'}
          </p>
        )}
        <div className="mt-3 flex flex-wrap gap-2">
          <Button onClick={() => downloadBlob(stuck.smallest, `${baseName(file.name)}-kompres.pdf`)}>
            <Download />
            Pakai {size}
          </Button>
          {!stuck.forced && (
            <Button variant="outline-destructive" onClick={onForce}>
              Paksa ke {targetLabel(target)}
            </Button>
          )}
        </div>
        {!stuck.forced && (
          <p className="mt-2.5 text-xs text-muted-foreground">
            <b>Tentang “Paksa”:</b> setiap halaman diubah menjadi gambar. Ukuran bisa tercapai, tetapi teks <b>tidak bisa diblok, dicari, atau disalin</b> lagi,
            dan tulisan kecil bisa sedikit buram.
          </p>
        )}
      </AlertDescription>
    </Alert>
  )
}
