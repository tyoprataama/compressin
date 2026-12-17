import { FileText, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { formatBytes } from '@/lib/format'

export function FileChip({ file, thumb, detail, onRemove }: { file: File; thumb?: string; detail?: string; onRemove?: () => void }) {
  return (
    <div className="flex items-center gap-3 rounded-lg border px-3 py-2.5">
      {thumb ? (
        <img src={thumb} alt="" className="size-10 shrink-0 rounded-md object-cover" />
      ) : (
        <span className="grid size-10 shrink-0 place-items-center rounded-md bg-destructive/10 text-destructive">
          <FileText className="size-4" />
        </span>
      )}
      <div className="min-w-0 flex-1">
        <div className="truncate text-sm font-medium">{file.name}</div>
        <div className="text-xs text-muted-foreground">
          {formatBytes(file.size)}
          {detail && ` · ${detail}`}
        </div>
      </div>
      {onRemove && (
        <Button variant="ghost" size="icon-sm" aria-label="Hapus file" onClick={onRemove}>
          <X />
        </Button>
      )}
    </div>
  )
}
