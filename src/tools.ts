import { FileText, Image, Layers, LayoutGrid, PenLine, RotateCw, Scissors, Shrink, SquareUser, type LucideIcon } from 'lucide-react'

export type Tool = { path: string; title: string; desc: string; icon: LucideIcon; color: string; main?: boolean }

const blue = 'bg-blue-500/10 text-blue-600 dark:text-blue-400'
const teal = 'bg-teal-500/10 text-teal-600 dark:text-teal-400'
const amber = 'bg-amber-500/15 text-amber-700 dark:text-amber-400'
const rose = 'bg-rose-500/10 text-rose-600 dark:text-rose-400'
const violet = 'bg-violet-500/10 text-violet-600 dark:text-violet-400'

export const TOOLS: Tool[] = [
  { path: '/kompres', title: 'Kompres', desc: 'Kecilkan foto atau PDF sampai ukuran target, mis. 200 KB.', icon: Shrink, color: blue, main: true },
  { path: '/gabung', title: 'Gabung PDF', desc: 'Satukan beberapa PDF jadi satu file.', icon: Layers, color: teal },
  { path: '/pisah', title: 'Pisah PDF', desc: 'Ambil halaman tertentu jadi file baru.', icon: Scissors, color: teal },
  { path: '/susun', title: 'Susun Halaman', desc: 'Geser, hapus, dan putar halaman PDF.', icon: LayoutGrid, color: teal },
  { path: '/putar', title: 'Putar', desc: 'Putar halaman yang miring atau terbalik.', icon: RotateCw, color: teal },
  { path: '/jpg-ke-pdf', title: 'JPG ke PDF', desc: 'Ubah foto atau hasil scan jadi PDF.', icon: Image, color: amber },
  { path: '/pdf-ke-jpg', title: 'PDF ke JPG', desc: 'Simpan tiap halaman PDF sebagai gambar.', icon: FileText, color: amber },
  { path: '/tanda-tangan', title: 'Tanda Tangan', desc: 'Gambar atau ketik nama, lalu taruh di PDF.', icon: PenLine, color: rose },
  { path: '/pas-foto', title: 'Pas Foto', desc: 'Potong 3×4, ganti latar merah/biru, siap cetak.', icon: SquareUser, color: violet },
]
