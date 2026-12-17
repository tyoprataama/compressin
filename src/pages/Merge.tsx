import { useState } from 'react'
import { Layers } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { ToolHeader } from '@/components/ToolHeader'
import { FileDrop } from '@/components/FileDrop'
import { OrderList, move } from '@/components/OrderList'
import { JobProgress } from '@/components/JobProgress'
import { ErrorAlert } from '@/components/ErrorAlert'
import { SavedAlert } from '@/components/SavedAlert'
import { useJob } from '@/hooks/useJob'
import { thumbKey, usePdfSources } from '@/hooks/usePdfSources'
import { assemble } from '@/lib/pdfOps'
import { formatBytes } from '@/lib/format'
import { pdfBlob } from '@/lib/pdf'
import { downloadBlob } from '@/lib/download'

export default function Merge() {
  const { sources, urls, add } = usePdfSources('first')
  const [order, setOrder] = useState<number[]>([])
  const [saved, setSaved] = useState<Blob | null>(null)
  const job = useJob()

  const open = (files: File[]) =>
    job.run(async (_signal, progress) => {
      progress({ text: 'Membuka PDF…', percent: 30 })
      const start = sources.length
      const added = await add(files)
      setOrder((o) => [...o, ...added.map((_, i) => start + i)])
      setSaved(null)
    })

  const merge = () =>
    job.run(async (_signal, progress) => {
      progress({ text: 'Menggabungkan…', percent: 50 })
      const pages = order.flatMap((src) => Array.from({ length: sources[src].pages }, (_, index) => ({ src, index, rotate: 0 })))
      const blob = pdfBlob(await assemble(sources.map((s) => s.lib), pages))
      setSaved(blob)
      downloadBlob(blob, 'gabungan.pdf')
    })

  const total = order.reduce((n, i) => n + sources[i].pages, 0)

  return (
    <>
      <ToolHeader title="Gabung PDF" desc="Pilih beberapa PDF, atur urutannya, lalu gabungkan jadi satu file." />
      <Card className="max-w-2xl">
        <CardContent className="space-y-4">
          {order.length > 0 && (
            <OrderList
              items={order.map((i) => ({ key: String(i), name: sources[i].name, detail: `${sources[i].pages} halaman · ${formatBytes(sources[i].size)}`, thumb: urls[thumbKey(i, 0)] }))}
              onMove={(a, b) => {
                setOrder((o) => move(o, a, b))
                setSaved(null)
              }}
              onRemove={(a) => {
                setOrder((o) => o.filter((_, k) => k !== a))
                setSaved(null)
              }}
            />
          )}
          <FileDrop accept={['application/pdf']} hint="Bisa pilih beberapa PDF sekaligus" multiple compact={order.length > 0} onFiles={open} onError={job.setError} />
          {job.status ? (
            <JobProgress status={job.status} onCancel={job.cancel} />
          ) : (
            <Button size="lg" className="w-full" disabled={order.length < 2} onClick={merge}>
              <Layers />
              {order.length < 2 ? 'Pilih minimal 2 PDF' : `Gabungkan ${order.length} PDF (${total} halaman)`}
            </Button>
          )}
          <ErrorAlert message={job.error} />
          <SavedAlert blob={saved} name="gabungan.pdf" />
        </CardContent>
      </Card>
    </>
  )
}
