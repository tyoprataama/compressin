import { cn } from '@/lib/utils'

/** Gambar mini halaman dengan kertas putih; putaran hanya tampilan. */
export function PageThumb({ url, rotate = 0, className }: { url?: string; rotate?: number; className?: string }) {
  return (
    <div className={cn('grid aspect-[1/1.1] place-items-center', className)}>
      {url ? (
        <img
          src={url}
          alt=""
          draggable={false}
          className="max-h-full max-w-[80%] rounded-[3px] bg-white shadow-sm ring-1 ring-black/10 transition-transform duration-200"
          style={{ transform: `rotate(${rotate}deg) scale(${rotate % 180 ? 0.72 : 1})` }}
        />
      ) : (
        <div className="aspect-[1/1.414] w-[72%] animate-pulse rounded-[3px] bg-muted" />
      )}
    </div>
  )
}
