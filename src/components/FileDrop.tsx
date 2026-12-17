import { useRef, useState } from 'react'
import { Plus, Upload } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { MAX_FILE_BYTES, MSG } from '@/lib/errors'

type Props = {
  accept: string[] // MIME, mis. ['application/pdf']
  hint: string
  multiple?: boolean
  onFiles: (files: File[]) => void
  onError: (msg: string) => void
  compact?: boolean
}

const EXT: Record<string, string[]> = {
  'application/pdf': ['pdf'],
  'image/jpeg': ['jpg', 'jpeg'],
  'image/png': ['png'],
  'image/webp': ['webp'],
}

/** Tipe file dari MIME, atau dari ekstensi kalau browser tidak mengisi MIME. */
export function fileKind(f: File): string {
  if (f.type) return f.type
  const ext = f.name.split('.').pop()?.toLowerCase() ?? ''
  return Object.keys(EXT).find((m) => EXT[m].includes(ext)) ?? ''
}

/** Periksa jenis & ukuran file sebelum diproses; galat ditampilkan, bukan dilempar. */
function takeFiles(list: FileList | null, { accept, hint, multiple, onFiles, onError }: Omit<Props, 'compact'>) {
  const files = Array.from(list ?? [])
  if (!files.length) return
  const bad = files.find((f) => !accept.includes(fileKind(f)))
  if (bad) return onError(`“${bad.name}” bukan jenis file yang didukung. ${hint}.`)
  if (files.some((f) => f.size > MAX_FILE_BYTES)) return onError(MSG.tooBig)
  if (files.some((f) => f.size === 0)) return onError('File kosong atau rusak.')
  onFiles(multiple ? files : files.slice(0, 1))
}

/** Tombol kecil untuk menambah file (mis. di bilah alat). */
export function PickButton({ label, ...props }: Omit<Props, 'compact'> & { label: string }) {
  const input = useRef<HTMLInputElement>(null)
  return (
    <>
      <Button variant="outline" size="sm" onClick={() => input.current?.click()}>
        <Plus />
        {label}
      </Button>
      <input
        ref={input}
        type="file"
        hidden
        multiple={props.multiple}
        accept={props.accept.join(',')}
        onChange={(e) => {
          takeFiles(e.target.files, props)
          e.target.value = ''
        }}
      />
    </>
  )
}

export function FileDrop({ accept, hint, multiple, onFiles, onError, compact }: Props) {
  const input = useRef<HTMLInputElement>(null)
  const [over, setOver] = useState(false)

  const take = (list: FileList | null) => takeFiles(list, { accept, hint, multiple, onFiles, onError })

  return (
    <div
      onDragOver={(e) => {
        e.preventDefault()
        setOver(true)
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault()
        setOver(false)
        take(e.dataTransfer.files)
      }}
      className={cn(
        'grid justify-items-center gap-2 rounded-xl border-2 border-dashed border-input bg-muted/40 px-4 text-center transition-colors',
        compact ? 'py-4' : 'py-6',
        over && 'border-primary bg-primary/5',
      )}
    >
      {!compact && (
        <span className="grid size-11 place-items-center rounded-full bg-primary/10 text-primary">
          <Upload className="size-5" />
        </span>
      )}
      <b className="text-sm">Tarik file ke sini</b>
      <span className="text-xs text-muted-foreground">atau</span>
      <Button variant="outline" size="sm" onClick={() => input.current?.click()}>
        Pilih file
      </Button>
      <span className="text-xs text-muted-foreground">{hint}</span>
      <input
        ref={input}
        type="file"
        hidden
        multiple={multiple}
        accept={accept.join(',')}
        onChange={(e) => {
          take(e.target.files)
          e.target.value = ''
        }}
      />
    </div>
  )
}
