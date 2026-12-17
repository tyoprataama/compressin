import { useState } from 'react'
import { Image } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { ToolHeader } from '@/components/ToolHeader'
import { FileDrop } from '@/components/FileDrop'
import { FileChip } from '@/components/FileChip'
import { PageThumb } from '@/components/PageThumb'
import { JobProgress } from '@/components/JobProgress'
import { ErrorAlert } from '@/components/ErrorAlert'
import { SavedAlert } from '@/components/SavedAlert'
import { useJob } from '@/hooks/useJob'
import { thumbKey, usePdfSources } from '@/hooks/usePdfSources'
import { pdfToImages } from '@/lib/pdfOps'
import { baseName } from '@/lib/format'
import { makeZip } from '@/lib/zip'
import { downloadBlob, outName } from '@/lib/download'

export default function PdfToImages() {
  const { sources, urls, add } = usePdfSources('first')
  const [file, setFile] = useState<File | null>(null)
  const [dpi, setDpi] = useState(150)
  const [saved, setSaved] = useState<{ blob: Blob; name: string } | null>(null)
  const job = useJob()
  const src = sources[0]

  const open = (files: File[]) =>
    job.run(async (_s, progress) => {
      progress({ text: 'Membuka PDF…', percent: 30 })
      await add(files)
      setFile(files[0])
    })

  const run = () =>
    job.run(async (signal, progress) => {
      if (!src || !file) return
      const pages = Array.from({ length: src.pages }, (_, i) => i)
      const jpgs = await pdfToImages(src.view, pages, dpi, {
        signal,
        onPage: (i, total) => progress({ text: `Menyimpan halaman ${i} dari ${total}…`, percent: (i / total) * 95 }),
      })
      const base = baseName(file.name)
      const out =
        jpgs.length === 1
          ? { blob: new Blob([jpgs[0] as BlobPart], { type: 'image/jpeg' }), name: `${base}.jpg` }
          : { blob: makeZip(jpgs.map((data, i) => ({ name: outName(`${base}-hal-${String(i + 1).padStart(2, '0')}.jpg`), data }))), name: `${base}-jpg.zip` }
      setSaved(out)
      downloadBlob(out.blob, out.name)
    })

  return (
    <>
      <ToolHeader title="PDF ke JPG" desc="Simpan setiap halaman PDF sebagai gambar JPG. Lebih dari satu halaman akan dikemas dalam satu file ZIP." />
      <Card className="max-w-2xl">
        <CardContent className="space-y-4">
          {!src || !file ? (
            <FileDrop accept={['application/pdf']} hint="Pilih satu PDF" onFiles={open} onError={job.setError} />
          ) : (
            <>
              <div className="flex items-center gap-4">
                <PageThumb url={urls[thumbKey(0, 0)]} className="w-20 shrink-0" />
                <div className="min-w-0 flex-1">
                  <FileChip file={file} detail={`${src.pages} halaman`} />
                </div>
              </div>
              <fieldset className="space-y-2 text-sm">
                <legend className="mb-1.5 text-[13px] font-medium">Ketajaman</legend>
                {[
                  [150, '150 DPI · cukup untuk layar dan kirim lewat chat'],
                  [300, '300 DPI · tajam untuk dicetak (file lebih besar)'],
                ].map(([v, label]) => (
                  <label key={v} className="flex items-center gap-2">
                    <input type="radio" checked={dpi === v} onChange={() => setDpi(v as number)} className="accent-[hsl(var(--primary))]" />
                    {label}
                  </label>
                ))}
              </fieldset>
              {job.status ? (
                <JobProgress status={job.status} onCancel={job.cancel} />
              ) : (
                <Button size="lg" className="w-full" onClick={run}>
                  <Image />
                  Simpan {src.pages} halaman sebagai JPG
                </Button>
              )}
            </>
          )}
          {job.status && !src && <JobProgress status={job.status} onCancel={job.cancel} />}
          <ErrorAlert message={job.error} />
          {saved && <SavedAlert blob={saved.blob} name={saved.name} />}
        </CardContent>
      </Card>
    </>
  )
}
