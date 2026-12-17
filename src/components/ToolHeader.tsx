import { ArrowLeft } from 'lucide-react'
import { Link } from 'react-router'

export function ToolHeader({ title, desc }: { title: string; desc: string }) {
  return (
    <div className="mb-5">
      <Link to="/" className="mb-3 inline-flex items-center gap-1.5 text-[13px] text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" />
        Semua alat
      </Link>
      <h1 className="text-xl font-semibold tracking-tight">{title}</h1>
      <p className="mt-1.5 max-w-[60ch] text-sm text-muted-foreground">{desc}</p>
    </div>
  )
}

export function Step({ n, title }: { n: number; title: string }) {
  return (
    <div className="mb-3 flex items-center gap-2.5">
      <span className="grid size-[22px] place-items-center rounded-full bg-foreground text-xs font-semibold text-background">{n}</span>
      <h2 className="text-[15px] font-semibold">{title}</h2>
    </div>
  )
}
