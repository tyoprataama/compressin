import { Link } from 'react-router'
import { Card } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { TOOLS } from '@/tools'
import { cn } from '@/lib/utils'

export default function Home() {
  return (
    <>
      <div className="mx-auto mb-8 max-w-[720px] text-center">
        <h1 className="text-[28px] font-bold leading-tight tracking-tight md:text-[40px]">Urus dokumen dengan cepat, tanpa unggah ke mana pun</h1>
        <p className="mt-3 text-[15px] text-muted-foreground md:text-[17px]">
          Kompres, gabung, potong, dan tanda tangani file langsung di browser.{' '}
          <b className="font-semibold text-foreground">File tidak pernah keluar dari perangkat Anda</b>: tanpa unggah, tanpa akun, tanpa pelacak, dan tetap bisa
          dipakai offline.
        </p>
      </div>
      <p className="mb-2.5 text-xs font-semibold uppercase tracking-wider text-muted-foreground">Pilih alat</p>
      <div className="grid grid-cols-2 gap-2.5 md:grid-cols-3 md:gap-4">
        {TOOLS.map((t) => (
          <Link key={t.path} to={t.path} className="group rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
            <Card className="relative flex h-full flex-col gap-2.5 p-3.5 transition-all group-hover:-translate-y-px group-hover:border-primary/60 group-hover:shadow-md md:flex-row md:gap-3.5 md:p-5">
              {t.main && <Badge className="absolute right-2.5 top-2.5">Utama</Badge>}
              <span className={cn('grid size-[38px] shrink-0 place-items-center rounded-[10px] md:size-11', t.color)}>
                <t.icon className="size-5" />
              </span>
              <div>
                <h2 className="text-sm font-semibold">{t.title}</h2>
                <p className="mt-0.5 text-xs leading-snug text-muted-foreground md:text-[13px]">{t.desc}</p>
              </div>
            </Card>
          </Link>
        ))}
      </div>
    </>
  )
}
