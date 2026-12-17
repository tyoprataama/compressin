import { useEffect } from 'react'
import { X } from 'lucide-react'

/** Tampilan layar penuh untuk memeriksa detail gambar. */
export function Zoom({ src, label, onClose }: { src: string; label: string; onClose: () => void }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    addEventListener('keydown', k)
    return () => removeEventListener('keydown', k)
  }, [onClose])
  return (
    <div role="dialog" aria-label={label} className="fixed inset-0 z-50 overflow-auto bg-black/85 p-4" onClick={onClose}>
      <button className="fixed right-4 top-4 grid size-10 place-items-center rounded-full bg-white/15 text-white" aria-label="Tutup">
        <X className="size-5" />
      </button>
      <p className="mb-3 text-center text-sm text-white/80">{label}</p>
      <img src={src} alt={label} className="mx-auto max-w-none" />
    </div>
  )
}
