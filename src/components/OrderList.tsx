import { ArrowDown, ArrowUp, FileText, X } from 'lucide-react'
import { Button } from '@/components/ui/button'

export type OrderItem = { key: string; name: string; detail: string; thumb?: string }

/** Daftar file yang bisa diurutkan dengan tombol naik/turun (mudah juga di HP). */
export function OrderList({ items, onMove, onRemove }: { items: OrderItem[]; onMove: (from: number, to: number) => void; onRemove: (i: number) => void }) {
  return (
    <ol className="space-y-2">
      {items.map((it, i) => (
        <li key={it.key} className="flex items-center gap-3 rounded-lg border px-3 py-2">
          <span className="w-5 text-center text-xs font-semibold text-muted-foreground">{i + 1}</span>
          {it.thumb ? (
            <img src={it.thumb} alt="" className="size-10 shrink-0 rounded bg-white object-contain ring-1 ring-black/10" />
          ) : (
            <span className="grid size-10 shrink-0 place-items-center rounded bg-muted text-muted-foreground">
              <FileText className="size-4" />
            </span>
          )}
          <div className="min-w-0 flex-1">
            <div className="truncate text-sm font-medium">{it.name}</div>
            <div className="text-xs text-muted-foreground">{it.detail}</div>
          </div>
          <div className="flex shrink-0">
            <Button variant="ghost" size="icon-sm" aria-label={`Naikkan ${it.name}`} disabled={i === 0} onClick={() => onMove(i, i - 1)}>
              <ArrowUp />
            </Button>
            <Button variant="ghost" size="icon-sm" aria-label={`Turunkan ${it.name}`} disabled={i === items.length - 1} onClick={() => onMove(i, i + 1)}>
              <ArrowDown />
            </Button>
            <Button variant="ghost" size="icon-sm" aria-label={`Hapus ${it.name}`} onClick={() => onRemove(i)}>
              <X />
            </Button>
          </div>
        </li>
      ))}
    </ol>
  )
}

export const move = <T,>(arr: T[], from: number, to: number) => {
  const a = [...arr]
  a.splice(to, 0, a.splice(from, 1)[0])
  return a
}
