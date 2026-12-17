import { useState } from 'react'
import { Download, GripVertical, RotateCw, Trash2, Undo2 } from 'lucide-react'
import { DndContext, KeyboardSensor, MouseSensor, TouchSensor, closestCenter, useSensor, useSensors, type DragEndEvent } from '@dnd-kit/core'
import { SortableContext, arrayMove, rectSortingStrategy, sortableKeyboardCoordinates, useSortable } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { ToolHeader } from '@/components/ToolHeader'
import { FileDrop, PickButton } from '@/components/FileDrop'
import { PageThumb } from '@/components/PageThumb'
import { JobProgress } from '@/components/JobProgress'
import { ErrorAlert } from '@/components/ErrorAlert'
import { SavedAlert } from '@/components/SavedAlert'
import { useJob } from '@/hooks/useJob'
import { thumbKey, usePdfSources } from '@/hooks/usePdfSources'
import { assemble } from '@/lib/pdfOps'
import { baseName, formatBytes } from '@/lib/format'
import { pdfBlob } from '@/lib/pdf'
import { downloadBlob } from '@/lib/download'
import { cn } from '@/lib/utils'

type Item = { id: string; src: number; index: number; rotate: number; deleted: boolean }

const TEXT = {
  susun: { title: 'Susun halaman PDF', desc: 'Geser kartu untuk mengubah urutan. Putar atau hapus halaman, lalu simpan sebagai PDF baru.' },
  putar: { title: 'Putar halaman PDF', desc: 'Ketuk tombol putar pada halaman yang miring, atau putar semua sekaligus, lalu simpan.' },
}

export default function Organize({ mode }: { mode: 'susun' | 'putar' }) {
  const { sources, urls, add } = usePdfSources('all')
  const [items, setItems] = useState<Item[]>([])
  const [saved, setSaved] = useState<Blob | null>(null)
  const job = useJob()
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    // Di HP: tekan-tahan sebentar untuk menggeser, supaya gulir halaman tetap normal.
    useSensor(TouchSensor, { activationConstraint: { delay: 200, tolerance: 8 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  )

  const open = (files: File[]) =>
    job.run(async (_s, progress) => {
      progress({ text: 'Membuka PDF…', percent: 30 })
      const start = sources.length
      const added = await add(files)
      const next = added.flatMap((s, k) =>
        Array.from({ length: s.pages }, (_, index) => ({ id: thumbKey(start + k, index), src: start + k, index, rotate: 0, deleted: false })),
      )
      setItems((it) => [...it, ...next])
      setSaved(null)
    })

  const update = (fn: (it: Item[]) => Item[]) => {
    setItems(fn)
    setSaved(null)
  }
  const rotate = (id: string) => update((it) => it.map((x) => (x.id === id ? { ...x, rotate: (x.rotate + 90) % 360 } : x)))
  const toggleDelete = (id: string) => update((it) => it.map((x) => (x.id === id ? { ...x, deleted: !x.deleted } : x)))
  const onDragEnd = ({ active, over }: DragEndEvent) => {
    if (!over || active.id === over.id) return
    update((it) => arrayMove(it, it.findIndex((x) => x.id === active.id), it.findIndex((x) => x.id === over.id)))
  }

  const kept = items.filter((x) => !x.deleted)
  const first = sources[0]
  const outName = first ? `${baseName(first.name)}-${mode === 'putar' ? 'diputar' : 'disusun'}.pdf` : 'hasil.pdf'

  const save = () =>
    job.run(async (_s, progress) => {
      progress({ text: 'Menyimpan PDF…', percent: 50 })
      const blob = pdfBlob(await assemble(sources.map((s) => s.lib), kept))
      setSaved(blob)
      downloadBlob(blob, outName)
    })

  if (!first)
    return (
      <>
        <ToolHeader {...TEXT[mode]} />
        <Card className="max-w-2xl p-5">
          {job.status ? (
            <JobProgress status={job.status} onCancel={job.cancel} />
          ) : (
            <FileDrop accept={['application/pdf']} hint="Pilih satu atau beberapa PDF" multiple onFiles={open} onError={job.setError} />
          )}
          {job.error && (
            <div className="mt-4">
              <ErrorAlert message={job.error} />
            </div>
          )}
        </Card>
      </>
    )

  return (
    <>
      <ToolHeader {...TEXT[mode]} />
      <Card>
        <div className="flex flex-wrap items-center justify-between gap-3 border-b px-4 py-3">
          <div className="min-w-0">
            <div className="truncate text-sm font-medium">{sources.length > 1 ? `${sources.length} PDF` : first.name}</div>
            <div className="text-xs text-muted-foreground">
              {items.length} halaman{items.length !== kept.length && ` · ${items.length - kept.length} dihapus`} ·{' '}
              {formatBytes(sources.reduce((n, s) => n + s.size, 0))}
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <PickButton label="Tambah PDF" accept={['application/pdf']} hint="Pilih PDF" multiple onFiles={open} onError={job.setError} />
            <Button variant="outline" size="sm" onClick={() => update((it) => it.map((x) => ({ ...x, rotate: (x.rotate + 90) % 360 })))}>
              <RotateCw />
              Putar semua
            </Button>
            <Button size="sm" disabled={!kept.length || job.busy} onClick={save}>
              <Download />
              Simpan PDF
            </Button>
          </div>
        </div>
        {(job.status || job.error || saved) && (
          <div className="space-y-3 border-b px-4 py-3">
            {job.status && <JobProgress status={job.status} onCancel={job.cancel} />}
            <ErrorAlert message={job.error} />
            <SavedAlert blob={saved} name={outName} />
          </div>
        )}
        <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
          <SortableContext items={items.map((x) => x.id)} strategy={rectSortingStrategy}>
            <ol className="grid grid-cols-2 gap-3 p-4 min-[560px]:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 lg:gap-4 lg:p-5">
              {items.map((x, i) => (
                <SortablePage key={x.id} item={x} n={i + 1} url={urls[x.id]} onRotate={() => rotate(x.id)} onDelete={() => toggleDelete(x.id)} />
              ))}
            </ol>
          </SortableContext>
        </DndContext>
      </Card>
    </>
  )
}

type PageProps = { item: Item; n: number; url?: string; onRotate: () => void; onDelete: () => void }

function SortablePage({ item, n, url, onRotate, onDelete }: PageProps) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: item.id })
  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={cn(
        'relative cursor-grab touch-manipulation rounded-[10px] border bg-muted/50 px-2.5 pb-1.5 pt-2.5 active:cursor-grabbing',
        isDragging && 'z-10 border-primary bg-card shadow-xl',
      )}
      {...attributes}
      {...listeners}
      aria-label={`Halaman ${n}${item.deleted ? ', akan dihapus' : ''}. Tekan spasi lalu panah untuk memindah.`}
    >
      <GripVertical className="absolute left-1.5 top-1.5 size-3.5 text-muted-foreground" aria-hidden />
      {item.rotate > 0 && (
        <Badge variant="secondary" className="absolute right-1.5 top-1.5">
          {item.rotate}°
        </Badge>
      )}
      <PageThumb url={url} rotate={item.rotate} className={cn(item.deleted && 'opacity-25')} />
      <div className={cn('mt-1.5 flex items-center justify-between', item.deleted && 'opacity-25')}>
        <span className="pl-1 text-xs font-semibold">{n}</span>
        <span className="flex">
          <Button variant="ghost" size="icon-sm" aria-label={`Putar halaman ${n}`} disabled={item.deleted} onClick={onRotate}>
            <RotateCw />
          </Button>
          <Button variant="ghost" size="icon-sm" aria-label={`Hapus halaman ${n}`} disabled={item.deleted} onClick={onDelete}>
            <Trash2 />
          </Button>
        </span>
      </div>
      {item.deleted && (
        <div className="absolute inset-0 grid place-content-center justify-items-center gap-1.5 rounded-[10px] bg-background/60 text-xs font-semibold text-destructive">
          <span className="flex items-center gap-1.5">
            <Trash2 className="size-3.5" />
            Akan dihapus
          </span>
          <Button variant="outline" size="sm" onClick={onDelete}>
            <Undo2 />
            Urungkan
          </Button>
        </div>
      )}
    </li>
  )
}
