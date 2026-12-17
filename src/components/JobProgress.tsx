import { Button } from '@/components/ui/button'
import { Progress } from '@/components/ui/progress'
import type { JobStatus } from '@/hooks/useJob'

export function JobProgress({ status, onCancel }: { status: JobStatus; onCancel: () => void }) {
  return (
    <div className="space-y-2" aria-live="polite">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs text-muted-foreground">{status.text}</span>
        <Button variant="ghost" size="sm" onClick={onCancel}>
          Batal
        </Button>
      </div>
      <Progress value={status.percent} />
    </div>
  )
}
