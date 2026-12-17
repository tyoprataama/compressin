import { CircleCheck } from 'lucide-react'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { formatBytes } from '@/lib/format'
import { downloadBlob, outName } from '@/lib/download'

/** Pemberitahuan hasil sudah diunduh, dengan tombol unduh ulang. */
export function SavedAlert({ blob, name, note }: { blob: Blob | null; name: string; note?: string }) {
  if (!blob) return null
  return (
    <Alert variant="success">
      <CircleCheck />
      <AlertDescription className="flex flex-wrap items-center justify-between gap-2">
        <span>
          <b>{outName(name)}</b> ({formatBytes(blob.size)}) sudah diunduh.{note && ` ${note}`}
        </span>
        <Button variant="outline" size="sm" onClick={() => downloadBlob(blob, name)}>
          Unduh lagi
        </Button>
      </AlertDescription>
    </Alert>
  )
}
