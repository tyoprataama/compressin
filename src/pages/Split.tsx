import { useState } from 'react'
import { Check, Scissors } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { ToolHeader } from '@/components/ToolHeader'
import { FileDrop } from '@/components/FileDrop'
import { FileChip } from '@/components/FileChip'
import { PageThumb } from '@/components/PageThumb'
import { JobProgress } from '@/components/JobProgress'
import { ErrorAlert } from '@/components/ErrorAlert'
import { SavedAlert } from '@/components/SavedAlert'
import { useJob } from '@/hooks/useJob'
import { thumbKey, usePdfSources } from '@/hooks/usePdfSources'
import { assemble, formatRanges, parseRanges } from '@/lib/pdfOps'
import { baseName } from '@/lib/format'
import { pdfBlob } from '@/lib/pdf'
import { makeZip } from '@/lib/zip'
import { downloadBlob, outName } from '@/lib/download'
import { cn } from '@/lib/utils'

export default function Split() {
  const { sources, urls, add } = usePdfSources('all')
  const [file, setFile] = useState<File | null>(null)
  const [text, setText] = useState('')
  const [separate, setSeparate] = useState(false)
  const [saved, setSaved] = useState<{ blob: Blob; name: string } | null>(null)
  const job = useJob()
  const src = sources[0]
  const parsed = src ? parseRanges(text, src.pages) : []
  const selected = Array.isArray(parsed) ? parsed : []

  const open = (files: File[]) =>
    job.run(async (_s, progress) => {
      progress({ text: 'Membuka PDF…', percent: 30 })
      await add(files)
      setFile(files[0])
    })

  const toggle = (i: number) => {
    const next = selected.includes(i) ? selected.filter((x) => x !== i) : [...selected, i]
    setText(formatRanges(next))
    setSaved(null)
  }

  const run = () =>
    job.run(async (signal, progress) => {
      if (!src || !file) return
      const base = baseName(file.name)
      if (!separate) {
        progress({ text: 'Menyusun PDF…', percent: 50 })
        const blob = pdfBlob(await assemble([src.lib], selected.map((index) => ({ src: 0, index, rotate: 0 }))))
        const name = `${base}-hal-${formatRanges(selected).replace(/\s/g, '')}.pdf`
        setSaved({ blob, name })
        return downloadBlob(blob, name)
      }
      const files = []
      for (const [k, index] of selected.entries()) {
        signal.throwIfAborted()
        progress({ text: `Memisah halaman ${index + 1}…`, percent: (k / selected.length) * 95 })
        files.push({ name: outName(`${base}-hal-${index + 1}.pdf`), data: await assemble([src.lib], [{ src: 0, index, rotate: 0 }]) })
      }
      const blob = files.length === 1 ? pdfBlob(files[0].data) : makeZip(files)
      const name = files.length === 1 ? files[0].name : `${base}-terpisah.zip`
      setSaved({ blob, name })
      downloadBlob(blob, name)
    })

  return (
    <>
      <ToolHeader title="Pisah PDF" desc="Ambil halaman tertentu jadi PDF baru, atau pisahkan setiap halaman jadi file sendiri." />
      <Card>
        <CardContent className="space-y-4">
          {!src || !file ? (
            <FileDrop accept={['application/pdf']} hint="Pilih satu PDF" onFiles={open} onError={job.setError} />
          ) : (
            <>
              <FileChip file={file} detail={`${src.pages} halaman`} />
              <div>
                <label htmlFor="ranges" className="mb-1.5 block text-[13px] font-medium">
                  Halaman yang diambil
                </label>
                <Input
                  id="ranges"
                  placeholder="mis. 1-3, 5, 8-10"
                  value={text}
                  onChange={(e) => {
                    setText(e.target.value)
                    setSaved(null)
                  }}
                  aria-invalid={typeof parsed === 'string' && text !== ''}
                />
                <p className={cn('mt-1.5 text-xs', typeof parsed === 'string' && text !== '' ? 'text-destructive' : 'text-muted-foreground')}>
                  {typeof parsed === 'string' && text !== '' ? parsed : 'Ketik rentang atau ketuk halaman di bawah untuk memilih.'}
                </p>
              </div>
              <div className="grid grid-cols-3 gap-2.5 sm:grid-cols-4 lg:grid-cols-6">
                {Array.from({ length: src.pages }, (_, i) => {
                  const on = selected.includes(i)
                  return (
                    <button
                      key={i}
                      type="button"
                      aria-pressed={on}
                      aria-label={`Halaman ${i + 1}`}
                      onClick={() => toggle(i)}
                      className={cn('relative rounded-lg border bg-muted/50 p-2 transition-colors', on && 'border-primary bg-primary/10 ring-1 ring-primary')}
                    >
                      <PageThumb url={urls[thumbKey(0, i)]} />
                      <span className="mt-1 block text-xs font-semibold">{i + 1}</span>
                      {on && (
                        <span className="absolute right-1.5 top-1.5 grid size-5 place-items-center rounded-full bg-primary text-primary-foreground">
                          <Check className="size-3" />
                        </span>
                      )}
                    </button>
                  )
                })}
              </div>
              <fieldset className="space-y-2 text-sm">
                <legend className="mb-1.5 text-[13px] font-medium">Hasil</legend>
                <label className="flex items-center gap-2">
                  <input type="radio" checked={!separate} onChange={() => setSeparate(false)} className="accent-[hsl(var(--primary))]" />
                  Satu PDF berisi halaman terpilih
                </label>
                <label className="flex items-center gap-2">
                  <input type="radio" checked={separate} onChange={() => setSeparate(true)} className="accent-[hsl(var(--primary))]" />
                  Setiap halaman jadi PDF sendiri (dalam satu ZIP)
                </label>
              </fieldset>
              {job.status ? (
                <JobProgress status={job.status} onCancel={job.cancel} />
              ) : (
                <Button size="lg" className="w-full sm:w-auto" disabled={!selected.length} onClick={run}>
                  <Scissors />
                  Ambil {selected.length || ''} halaman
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
