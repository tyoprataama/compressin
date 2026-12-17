import { useEffect, useRef, useState } from 'react'
import { FileText } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { ToolHeader } from '@/components/ToolHeader'
import { FileDrop } from '@/components/FileDrop'
import { OrderList, move } from '@/components/OrderList'
import { JobProgress } from '@/components/JobProgress'
import { ErrorAlert } from '@/components/ErrorAlert'
import { SavedAlert } from '@/components/SavedAlert'
import { useJob } from '@/hooks/useJob'
import { imagesToPdf } from '@/lib/pdfOps'
import { baseName, formatBytes } from '@/lib/format'
import { pdfBlob } from '@/lib/pdf'
import { downloadBlob } from '@/lib/download'

type Img = { key: string; file: File; url: string }
let seq = 0

export default function ImagesToPdf() {
  const [imgs, setImgs] = useState<Img[]>([])
  const [size, setSize] = useState<'a4' | 'gambar'>('a4')
  const [saved, setSaved] = useState<{ blob: Blob; name: string } | null>(null)
  const job = useJob()
  const urls = useRef<string[]>([])
  useEffect(() => () => urls.current.forEach((u) => URL.revokeObjectURL(u)), [])

  const add = (files: File[]) => {
    const next = files.map((file) => ({ key: String(seq++), file, url: URL.createObjectURL(file) }))
    urls.current.push(...next.map((n) => n.url))
    setImgs((i) => [...i, ...next])
    setSaved(null)
  }

  const run = () =>
    job.run(async (signal, progress) => {
      const bytes = await imagesToPdf(
        imgs.map((i) => i.file),
        size,
        { signal, onImage: (i, total) => progress({ text: `Memproses foto ${i} dari ${total}…`, percent: (i / total) * 95 }) },
      )
      const name = imgs.length === 1 ? `${baseName(imgs[0].file.name)}.pdf` : 'foto.pdf'
      const blob = pdfBlob(bytes)
      setSaved({ blob, name })
      downloadBlob(blob, name)
    })

  return (
    <>
      <ToolHeader title="JPG ke PDF" desc="Ubah foto atau hasil scan jadi satu PDF. Atur urutannya, satu foto satu halaman." />
      <Card className="max-w-2xl">
        <CardContent className="space-y-4">
          {imgs.length > 0 && (
            <OrderList
              items={imgs.map((i) => ({ key: i.key, name: i.file.name, detail: formatBytes(i.file.size), thumb: i.url }))}
              onMove={(a, b) => setImgs((x) => move(x, a, b))}
              onRemove={(a) => setImgs((x) => x.filter((_, k) => k !== a))}
            />
          )}
          <FileDrop
            accept={['image/jpeg', 'image/png', 'image/webp']}
            hint="JPG, PNG, atau WebP · bisa pilih banyak"
            multiple
            compact={imgs.length > 0}
            onFiles={add}
            onError={job.setError}
          />
          <fieldset className="space-y-2 text-sm">
            <legend className="mb-1.5 text-[13px] font-medium">Ukuran halaman</legend>
            <label className="flex items-center gap-2">
              <input type="radio" checked={size === 'a4'} onChange={() => setSize('a4')} className="accent-[hsl(var(--primary))]" />
              A4 (foto dipasang di tengah dengan tepi)
            </label>
            <label className="flex items-center gap-2">
              <input type="radio" checked={size === 'gambar'} onChange={() => setSize('gambar')} className="accent-[hsl(var(--primary))]" />
              Sesuai ukuran foto
            </label>
          </fieldset>
          {job.status ? (
            <JobProgress status={job.status} onCancel={job.cancel} />
          ) : (
            <Button size="lg" className="w-full" disabled={!imgs.length} onClick={run}>
              <FileText />
              Buat PDF{imgs.length ? ` (${imgs.length} halaman)` : ''}
            </Button>
          )}
          <ErrorAlert message={job.error} />
          {saved && <SavedAlert blob={saved.blob} name={saved.name} />}
        </CardContent>
      </Card>
    </>
  )
}
