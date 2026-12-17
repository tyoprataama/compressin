import { useEffect, useMemo, useRef, useState, type PointerEvent as RPointerEvent } from 'react'
import { CircleCheck, Download, Eraser, ImageOff, ImageUp, Move, Paintbrush, RotateCcw, Sparkles, Undo2, ZoomIn, ZoomOut } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Input, NativeSelect } from '@/components/ui/input'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { ToolHeader } from '@/components/ToolHeader'
import { FileDrop, PickButton } from '@/components/FileDrop'
import { JobProgress } from '@/components/JobProgress'
import { ErrorAlert } from '@/components/ErrorAlert'
import { useJob } from '@/hooks/useJob'
import { CM_SIZES, INCH_SIZES, cropRect, customSize, encodePhoto, jpeg300, outputSize, parseHex, png300, renderPhoto, renderSheet, sheetLayout, type PhotoSize } from '@/lib/pasFoto'
import { composeCutout, removeBackground, type Matte } from '@/lib/segment'
import { context2d, decodeImage, makeCanvas } from '@/lib/image'
import { formatBytes, parseNumber } from '@/lib/format'
import { downloadBlob, outName } from '@/lib/download'
import { cn } from '@/lib/utils'

const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp']
const WORK_MAX = 2400 // sisi terpanjang foto kerja: cukup untuk 4R 300 DPI (1800 px), tetap ringan
const MAX_ZOOM = 5 // perbesar foto di bingkai (mengubah potongan)
const MAX_LENS = 8 // perbesar tampilan saja, untuk kuas (potongan tetap)
const COLORS = [
  { label: 'Merah', value: '#c62828' },
  { label: 'Biru', value: '#1565c0' },
  { label: 'Putih', value: '#ffffff' },
]
const TRANSPARENT = 'transparent'
const CHECKER = 'repeating-conic-gradient(#d4d4d8 0% 25%, #fff 0% 50%) 0 0 / 14px 14px'
// Resolusi saat merapikan tepi hasil hapus latar (sisi terpanjang).
const TIERS = [
  { label: 'Standar', side: 1024, hint: 'cepat' },
  { label: 'Tinggi', side: 1600, hint: '' },
  { label: 'Maksimal', side: WORK_MAX, hint: 'lebih lama' },
]
const UNDO_STEPS = 15
// Resolusi file pas foto. Ukuran cetak tetap; makin tinggi DPI makin jernih (file lebih besar).
const OUT_TIERS = [
  { label: 'Standar', dpi: 300 },
  { label: 'Jernih', dpi: 600 },
  { label: 'Maksimal', dpi: 0 }, // sebesar foto aslinya
]
const LIMITS = [
  { label: 'Tanpa batas', bytes: 0 },
  { label: '100 KB', bytes: 100_000 },
  { label: '200 KB', bytes: 200_000 },
  { label: '500 KB', bytes: 500_000 },
  { label: '1 MB', bytes: 1_000_000 },
]

type View = { zoom: number; cx: number; cy: number }
type Tool = 'geser' | 'hapus' | 'pulihkan'
const TOOLS: { id: Tool; label: string; icon: typeof Move }[] = [
  { id: 'geser', label: 'Geser', icon: Move },
  { id: 'hapus', label: 'Hapus', icon: Eraser },
  { id: 'pulihkan', label: 'Pulihkan', icon: Paintbrush },
]
const HINT: Record<Tool, string> = {
  geser: 'Seret = geser · cubit/Ctrl+scroll = perbesar',
  hapus: 'Usap = hapus · 2 jari/Spasi+seret = geser',
  pulihkan: 'Usap = pulihkan · 2 jari/Spasi+seret = geser',
}
type Lens = { zoom: number; px: number; py: number } // px, py = titik foto di tengah editor

/**
 * Ujung kuas lembut: lingkaran putih yang memudar ke tepi, dicap berulang sepanjang usapan.
 * `softness` 1–100: lebar bagian yang memudar (% jari-jari); sisanya padat.
 */
function softStamp(r: number, softness: number) {
  const c = makeCanvas(2 * r + 2, 2 * r + 2)
  const ctx = context2d(c)
  const g = ctx.createRadialGradient(r + 1, r + 1, 0, r + 1, r + 1, r)
  g.addColorStop(0, 'rgba(255,255,255,.3)')
  g.addColorStop(Math.max(0, 1 - softness / 100), 'rgba(255,255,255,.3)')
  g.addColorStop(1, 'rgba(255,255,255,0)')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, c.width, c.height)
  return c
}
const START: View = { zoom: 1, cx: 0.5, cy: 0.5 }

/** Slider dengan jalur terisi; `--fill` = posisi sekarang dalam persen. */
function Slider({ value, min, max, onChange, label, className }: { value: number; min: number; max: number; onChange: (v: number) => void; label?: string; className?: string }) {
  return (
    <input
      type="range"
      min={min}
      max={max}
      value={value}
      onChange={(e) => onChange(+e.target.value)}
      aria-label={label}
      className={cn('slider min-w-0', className)}
      style={{ '--fill': `${((value - min) / (max - min)) * 100}%` } as React.CSSProperties}
    />
  )
}

function SizeButton({ size, active, onClick }: { size: PhotoSize; active: boolean; onClick: () => void }) {
  const inch = size.unit === 'in'
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={cn(
        'rounded-md border border-input px-1.5 py-2.5 text-center transition-colors hover:bg-muted',
        active && !inch && 'border-primary bg-primary/10 ring-1 ring-inset ring-primary',
        active && inch && 'border-inch bg-inch-muted ring-1 ring-inset ring-inch',
      )}
    >
      <b className={cn('block text-[15px]', inch && 'text-inch')}>{size.label}</b>
      <small className="block text-[11px] text-muted-foreground">{size.sub}</small>
    </button>
  )
}

export default function PasFoto() {
  const [file, setFile] = useState<File | null>(null)
  const [work, setWork] = useState<HTMLCanvasElement | null>(null)
  const [matte, setMatte] = useState<Matte | null>(null)
  const [original, setOriginal] = useState(false) // sementara pakai latar asli; hasil hapus latar tetap disimpan
  const [tier, setTier] = useState(1)
  const [edits, setEdits] = useState(0) // naik tiap selesai satu usapan kuas
  const [tool, setTool] = useState<Tool>('geser')
  const [brush, setBrush] = useState(20) // jari-jari kuas, piksel layar
  const [softness, setSoftness] = useState(60) // kelembutan ujung kuas, 0 = tajam
  const [panKey, setPanKey] = useState(false) // Spasi ditahan: seret = geser
  const [lens, setLens] = useState<Lens | null>(null)
  const [sizeId, setSizeId] = useState('3x4cm')
  const [custom, setCustom] = useState({ w: '3,5', h: '4,5', unit: 'cm' as 'cm' | 'px' })
  const [bg, setBg] = useState(COLORS[0].value)
  const [hexText, setHexText] = useState(COLORS[0].value.toUpperCase()) // isi kolom kode warna
  const [limit, setLimit] = useState(0)
  const [format, setFormat] = useState<'jpg' | 'png'>('jpg')
  const [outTier, setOutTier] = useState(1)
  const [view, setView] = useState<View>(START)
  const [box, setBox] = useState({ w: 0, h: 0 })
  const [note, setNote] = useState<string | null>(null)
  const job = useJob()
  const editor = useRef<HTMLDivElement>(null)
  const display = useRef<HTMLCanvasElement>(null)
  const mini = useRef<HTMLCanvasElement>(null)
  const pointers = useRef(new Map<number, { x: number; y: number }>())
  const lastDab = useRef<{ x: number; y: number } | null>(null)
  const stroke = useRef({ rad: 1, gap: 0, stamp: null as HTMLCanvasElement | null })
  const dirty = useRef<{ x0: number; y0: number; x1: number; y1: number } | null>(null)
  const frame = useRef(0)
  const cursorEl = useRef<HTMLSpanElement>(null)
  const wheel = useRef<(e: WheelEvent) => void>(() => {})
  const hovering = useRef(false)
  const strokeStart = useRef(0)
  const history = useRef<Uint8ClampedArray[]>([]) // masker sebelum tiap usapan, untuk Urungkan
  const aiMask = useRef<Uint8ClampedArray | null>(null) // masker asli dari AI, untuk Reset kuas

  const customResult = customSize(parseNumber(custom.w) ?? NaN, parseNumber(custom.h) ?? NaN, custom.unit)
  const size: PhotoSize | null =
    sizeId === 'custom' ? (typeof customResult === 'string' ? null : customResult) : [...CM_SIZES, ...INCH_SIZES].find((s) => s.id === sizeId)!
  const aspect = size ? size.w / size.h : 3 / 4
  // eslint-disable-next-line react-hooks/exhaustive-deps -- `edits` menandai masker berubah oleh kuas
  const cutout = useMemo(() => (matte && !original ? composeCutout(matte) : null), [matte, original, edits])
  const source = cutout ?? work
  const crop = useMemo(() => (work ? cropRect(work.width, work.height, aspect, view.zoom, view.cx, view.cy) : null), [work, aspect, view])
  const fill = cutout ? bg : '#ffffff'
  const png = format === 'png' || fill === TRANSPARENT // JPG tidak bisa transparan

  // Kolom kode warna ikut berubah saat warna dipilih dari bulatan/pemilih warna.
  useEffect(() => {
    if (bg !== TRANSPARENT) setHexText((t) => (parseHex(t) === bg ? t : bg.toUpperCase()))
  }, [bg])

  // Pesan lama tidak berlaku lagi setelah ukuran/batas berubah.
  const { setError } = job
  useEffect(() => {
    setError(null)
    setNote(null)
  }, [sizeId, custom, limit, format, outTier, setError])

  // Ukuran area editor (untuk menghitung bingkai).
  useEffect(() => {
    const el = editor.current
    if (!el) return
    const ro = new ResizeObserver(([e]) => setBox({ w: e.contentRect.width, h: e.contentRect.height }))
    ro.observe(el)
    return () => ro.disconnect()
  }, [work])

  // Layar memakai ukuran foto kerja penuh: tetap tajam saat diperbesar, dan kuas cukup menggambar ulang bagian kecil.
  useEffect(() => {
    const c = display.current
    if (!c || !source) return
    c.width = source.width
    c.height = source.height
    const ctx = context2d(c)
    ctx.clearRect(0, 0, c.width, c.height)
    ctx.drawImage(source, 0, 0)
  }, [source])

  // Pratinjau kecil hasil akhir.
  useEffect(() => {
    const c = mini.current
    if (!c || !source || !crop || !size) return
    const id = requestAnimationFrame(() => {
      const h = 132
      const w = Math.round(h * aspect)
      const out = renderPhoto(source, crop, w * 2, h * 2, fill)
      c.width = out.width
      c.height = out.height
      context2d(c).drawImage(out, 0, 0)
      c.style.width = `${w}px`
      c.style.height = `${h}px`
    })
    return () => cancelAnimationFrame(id)
  }, [source, crop, fill, size, aspect])

  // Roda mouse = perbesar/perkecil (perlu non-pasif agar halaman tidak ikut bergulir).
  useEffect(() => {
    const el = editor.current
    if (!el) return
    const onWheel = (e: WheelEvent) => wheel.current(e)
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [work])

  // Tahan Spasi di atas editor = seret untuk geser (seperti aplikasi gambar), tanpa pindah alat.
  useEffect(() => {
    const typing = (e: KeyboardEvent) => e.target instanceof HTMLElement && /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)
    const down = (e: KeyboardEvent) => {
      if (e.code !== 'Space' || typing(e) || !(hovering.current || document.activeElement === editor.current)) return
      e.preventDefault() // jangan gulir halaman
      setPanKey(true)
    }
    const up = (e: KeyboardEvent) => e.code === 'Space' && setPanKey(false)
    const blur = () => setPanKey(false)
    window.addEventListener('keydown', down)
    window.addEventListener('keyup', up)
    window.addEventListener('blur', blur)
    return () => {
      window.removeEventListener('keydown', down)
      window.removeEventListener('keyup', up)
      window.removeEventListener('blur', blur)
    }
  }, [])

  const open = (files: File[]) =>
    job.run(async (_s, progress) => {
      progress({ text: 'Membuka foto…', percent: 40 })
      const bmp = await decodeImage(files[0])
      const k = Math.min(1, WORK_MAX / Math.max(bmp.width, bmp.height))
      const c = makeCanvas(bmp.width * k, bmp.height * k)
      context2d(c).drawImage(bmp, 0, 0, c.width, c.height)
      bmp.close()
      setWork(c)
      setMatte(null)
      setLens(null)
      setOriginal(false)
      history.current = []
      aiMask.current = null
      setTool('geser')
      setFile(files[0])
      setView(START)
      setNote(null)
    })

  const removeBg = () =>
    job.run(async (signal, progress) => {
      if (!work) return
      const stages = {
        load: { text: 'Memuat AI (pertama kali ±5 detik)…', percent: 20 },
        run: { text: 'Mengenali orang di foto…', percent: 50 },
        refine: { text: 'Merapikan tepi rambut dan telinga…', percent: 80 },
      }
      const m = await removeBackground(work, signal, (stage) => progress(stages[stage]), TIERS[tier].side)
      history.current = []
      aiMask.current = readMask(m)
      setMatte(m)
      setOriginal(false)
      setBg(TRANSPARENT) // langsung terlihat latarnya sudah hilang; warna bisa dipilih sesudahnya
      setTool('geser')
    })

  /** Salin/isi alfa masker saja (¼ memori dibanding gambar penuh). */
  const readMask = (m: Matte) => {
    const d = context2d(m.mask).getImageData(0, 0, m.mask.width, m.mask.height).data
    const a = new Uint8ClampedArray(d.length / 4)
    for (let i = 0; i < a.length; i++) a[i] = d[i * 4 + 3]
    return a
  }
  const writeMask = (m: Matte, a: Uint8ClampedArray) => {
    const img = new ImageData(m.mask.width, m.mask.height)
    for (let i = 0; i < a.length; i++) img.data.set([255, 255, 255, a[i]], i * 4)
    context2d(m.mask).putImageData(img, 0, 0)
  }
  const remember = (m: Matte) => {
    history.current.push(readMask(m))
    if (history.current.length > UNDO_STEPS) history.current.shift()
  }
  const undo = () => {
    const prev = history.current.pop()
    if (!matte || !prev) return
    writeMask(matte, prev)
    setEdits((n) => n + 1)
  }
  const resetBrush = () => {
    if (!matte || !aiMask.current) return
    remember(matte) // reset juga bisa diurungkan
    writeMask(matte, aiMask.current)
    setEdits((n) => n + 1)
  }

  // Bingkai di tengah editor, maksimal 84% tinggi/lebar.
  const fh = Math.min(box.h * 0.84, (box.w * 0.84) / aspect)
  const fw = fh * aspect
  const s = crop ? fw / crop.w : 1 // piksel layar per piksel foto kerja (tanpa perbesar tampilan)
  const center = (l: Lens | null) => (l ? [l.px, l.py] : crop ? [crop.x + crop.w / 2, crop.y + crop.h / 2] : [0, 0])
  const L = lens?.zoom ?? 1
  const S = s * L // piksel layar per piksel foto, termasuk perbesar tampilan

  const moveBy = (dx: number, dy: number, zoomBy = 1) => {
    if (!work || !crop) return
    const zoom = Math.min(MAX_ZOOM, Math.max(1, view.zoom * zoomBy))
    const c = cropRect(work.width, work.height, aspect, zoom, crop.cx - dx / s / work.width, crop.cy - dy / s / work.height)
    setView({ zoom, cx: c.cx, cy: c.cy })
  }

  // Posisi foto di layar. Tanpa perbesar tampilan: bagian `crop` tepat mengisi bingkai.
  const [pcx, pcy] = center(lens)
  const left = box.w / 2 - pcx * S
  const top = box.h / 2 - pcy * S
  const painting = tool !== 'geser' && !!cutout
  const lensMode = painting || !!lens // roda/cubit memperbesar tampilan, bukan potongan

  /** Perbesar tampilan di sekitar titik layar (mx, my); bingkai/potongan tidak berubah. */
  const zoomLens = (factor: number, mx = box.w / 2, my = box.h / 2) =>
    setLens((prev) => {
      const z = Math.min(MAX_LENS, Math.max(1, (prev?.zoom ?? 1) * factor))
      if (z === 1) return null
      const [cx, cy] = center(prev)
      const Sp = s * (prev?.zoom ?? 1)
      const qx = (mx - box.w / 2) / Sp + cx // titik foto di bawah jari/mouse
      const qy = (my - box.h / 2) / Sp + cy
      return { zoom: z, px: qx - (mx - box.w / 2) / (s * z), py: qy - (my - box.h / 2) / (s * z) }
    })
  const panLens = (dx: number, dy: number) =>
    setLens((l) => l && work && { ...l, px: Math.min(work.width, Math.max(0, l.px - dx / (s * l.zoom))), py: Math.min(work.height, Math.max(0, l.py - dy / (s * l.zoom))) })

  /** Geser: tampilan kalau sedang diperbesar, kalau tidak posisi foto di bingkai. */
  const pan = (dx: number, dy: number) => (lens ? panLens(dx, dy) : moveBy(dx, dy))

  // Trackpad 2 jari = geser; cubit trackpad / Ctrl(⌘)+scroll = perbesar.
  wheel.current = (e) => {
    e.preventDefault()
    if (!(e.ctrlKey || e.metaKey)) return pan(-e.deltaX, -e.deltaY)
    const f = Math.exp(-e.deltaY * 0.01)
    const r = editor.current!.getBoundingClientRect()
    if (lensMode) zoomLens(f, e.clientX - r.left, e.clientY - r.top)
    else setView((v) => ({ ...v, zoom: Math.min(MAX_ZOOM, Math.max(1, v.zoom * f)) }))
  }

  /** Gambar ulang hanya kotak yang tersentuh kuas (jauh lebih ringan daripada seluruh foto). */
  const redrawDirty = () => {
    const d = dirty.current
    const c = display.current
    dirty.current = null
    if (!d || !c || !matte) return
    const x = Math.max(0, Math.floor(d.x0))
    const y = Math.max(0, Math.floor(d.y0))
    const w = Math.min(c.width, Math.ceil(d.x1)) - x
    const h = Math.min(c.height, Math.ceil(d.y1)) - y
    if (w <= 0 || h <= 0) return
    const ctx = context2d(c)
    ctx.save()
    ctx.beginPath()
    ctx.rect(x, y, w, h)
    ctx.clip() // 'source-in' menghapus semua di luar gambar; batasi ke kotak ini
    ctx.clearRect(x, y, w, h)
    ctx.drawImage(matte.mask, x, y, w, h, x, y, w, h)
    ctx.globalCompositeOperation = 'source-in'
    ctx.drawImage(matte.fg, x, y, w, h, x, y, w, h)
    ctx.restore()
  }

  /** Satu langkah kuas di koordinat foto kerja. */
  const paintTo = (pt: { x: number; y: number }) => {
    if (!matte) return
    const { rad, stamp } = stroke.current
    const from = lastDab.current ?? pt
    const ctx = context2d(matte.mask)
    ctx.save()
    ctx.globalCompositeOperation = tool === 'hapus' ? 'destination-out' : 'source-over'
    if (stamp) {
      // Lembut: cap berulang tiap 15% jari-jari; sisa jarak dibawa ke langkah berikutnya.
      const dist = Math.hypot(pt.x - from.x, pt.y - from.y)
      const step = Math.max(0.5, rad * 0.15)
      let t = stroke.current.gap
      for (; t <= dist; t += step) {
        const k = dist ? t / dist : 0
        ctx.drawImage(stamp, from.x + (pt.x - from.x) * k - rad - 1, from.y + (pt.y - from.y) * k - rad - 1)
      }
      stroke.current.gap = t - dist
    } else {
      ctx.strokeStyle = '#fff'
      ctx.lineCap = ctx.lineJoin = 'round'
      ctx.lineWidth = rad * 2
      ctx.beginPath()
      ctx.moveTo(from.x, from.y)
      ctx.lineTo(pt.x + 0.01, pt.y)
      ctx.stroke()
    }
    ctx.restore()
    lastDab.current = pt
    const m = rad + 2
    const d = dirty.current
    dirty.current = {
      x0: Math.min(d?.x0 ?? Infinity, from.x - m, pt.x - m),
      y0: Math.min(d?.y0 ?? Infinity, from.y - m, pt.y - m),
      x1: Math.max(d?.x1 ?? -Infinity, from.x + m, pt.x + m),
      y1: Math.max(d?.y1 ?? -Infinity, from.y + m, pt.y + m),
    }
  }

  const dab = (e: RPointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect()
    // Semua titik antara dua frame (bukan hanya yang terakhir) → garis tidak patah-patah.
    const evs = e.nativeEvent.getCoalescedEvents?.() ?? []
    for (const ev of evs.length ? evs : [e.nativeEvent]) paintTo({ x: (ev.clientX - r.left - left) / S, y: (ev.clientY - r.top - top) / S })
    cancelAnimationFrame(frame.current)
    frame.current = requestAnimationFrame(redrawDirty)
  }

  const endStroke = () => {
    if (!lastDab.current) return
    lastDab.current = null
    setEdits((n) => n + 1)
  }

  const moveCursor = (e: RPointerEvent<HTMLDivElement>) => {
    const el = cursorEl.current
    if (!el) return
    const r = e.currentTarget.getBoundingClientRect()
    el.style.translate = `${e.clientX - r.left - brush}px ${e.clientY - r.top - brush}px`
    el.style.opacity = '1'
  }

  /**
   * Jari kedua menyentuh tepat setelah jari pertama: coretan pendek itu tidak disengaja, batalkan.
   * Coretan yang sudah lama tetap disimpan.
   */
  const stopStroke = () => {
    if (!lastDab.current || !matte || performance.now() - strokeStart.current > 400) return endStroke()
    const before = history.current.pop()
    if (before) writeMask(matte, before)
    lastDab.current = null
    setEdits((n) => n + 1)
  }

  const onPointerDown = (e: RPointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId)
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    // Klik kanan/tengah atau Spasi ditahan = geser, walau alat kuas aktif.
    const wantsPan = panKey || e.button === 1 || e.button === 2
    if (painting && matte && pointers.current.size === 1 && !wantsPan) {
      const rad = brush / S
      stroke.current = { rad, gap: 0, stamp: softness > 0 ? softStamp(Math.max(1, Math.round(rad)), softness) : null }
      lastDab.current = null
      strokeStart.current = performance.now()
      remember(matte)
      dab(e)
    } else stopStroke() // jari kedua/ketiga: berhenti menggambar, mulai geser/cubit
  }
  const onPointerMove = (e: RPointerEvent<HTMLDivElement>) => {
    if (painting) moveCursor(e)
    const ps = pointers.current
    const prev = ps.get(e.pointerId)
    if (!prev) return
    const [dx, dy] = [e.clientX - prev.x, e.clientY - prev.y]
    if (ps.size === 1) {
      if (lastDab.current) dab(e)
      else pan(dx, dy) // alat Geser, Spasi/klik kanan, atau sisa jari setelah cubit
    } else {
      // 2 jari atau lebih: geser bersama jari, dan cubit untuk perbesar (pakai dua jari pertama).
      const other = [...ps.entries()].find(([id]) => id !== e.pointerId)![1]
      const before = Math.hypot(prev.x - other.x, prev.y - other.y)
      const after = Math.hypot(e.clientX - other.x, e.clientY - other.y)
      const k = ps.size // tiap jari menyumbang 1/k gerakan
      const f = ps.size === 2 && before > 0 ? after / before : 1
      if (lensMode) {
        const r = e.currentTarget.getBoundingClientRect()
        if (f !== 1) zoomLens(f, (e.clientX + other.x) / 2 - r.left, (e.clientY + other.y) / 2 - r.top)
        panLens(dx / k, dy / k)
      } else moveBy(dx / k, dy / k, f)
    }
    ps.set(e.pointerId, { x: e.clientX, y: e.clientY })
  }
  const onPointerUp = (e: RPointerEvent<HTMLDivElement>) => {
    pointers.current.delete(e.pointerId)
    endStroke()
  }

  const name = size ? size.label.replace(/×/g, 'x').replace(/,/g, '.').replace(/\s/g, '') : 'foto'

  // Ukuran piksel "sendiri" sudah pasti; resolusi hanya berlaku untuk ukuran cm/inci.
  const pxFixed = sizeId === 'custom' && custom.unit === 'px'
  const outs = OUT_TIERS.map((t) => (size && crop ? outputSize(size, crop.w, pxFixed ? 300 : t.dpi) : null))
  const out = outs[outTier]

  const download = () =>
    job.run(async (_s, progress) => {
      if (!source || !crop || !size || !out) return
      progress({ text: 'Menyimpan pas foto…', percent: 50 })
      setNote(null)
      const photo = renderPhoto(source, crop, out.w, out.h, fill)
      const r = png ? { blob: await png300(photo, out.dpi) } : await encodePhoto(photo, limit || null, out.dpi)
      if ('smallest' in r) return job.setError(`Pas foto ${size.label} paling kecil ${formatBytes(r.smallest)} di resolusi ini. Pilih batas yang lebih besar atau resolusi Standar.`)
      const fname = outName(`pas-foto-${name}.${png ? 'png' : 'jpg'}`)
      downloadBlob(r.blob, fname)
      setNote(`${fname} (${formatBytes(r.blob.size)}, ${out.w}×${out.h} px, ${out.dpi} DPI${fill === TRANSPARENT ? ', latar transparan' : ''}) sudah diunduh.`)
    })

  const sheetCount = size && out ? sheetLayout(Math.round(1200 * out.k), Math.round(1800 * out.k), out.w, out.h, 24 * out.k, 36 * out.k).spots.length : 0
  const downloadSheet = () =>
    job.run(async (_s, progress) => {
      if (!source || !crop || !size || !out) return
      progress({ text: 'Menyusun lembar cetak…', percent: 50 })
      const blob = await jpeg300(renderSheet(renderPhoto(source, crop, out.w, out.h, fill), out.k), 0.95, out.dpi)
      const sheetName = outName(`lembar-4R-${name}.jpg`)
      downloadBlob(blob, sheetName)
      setNote(`${sheetName}: lembar 4R berisi ${sheetCount} foto ${size.label} sudah diunduh (JPG${fill === TRANSPARENT ? ', latar putih' : ''}). Cetak di kertas 4R (4×6 inci) tanpa diperbesar.`)
    })

  const title = 'Pas foto'
  const desc = 'Atur posisi wajah di bingkai, pilih ukuran dan warna latar, lalu unduh siap cetak (300–600 DPI).'

  if (!work || !file)
    return (
      <>
        <ToolHeader title={title} desc={desc} />
        <Card className="max-w-2xl p-5">
          {job.status ? (
            <JobProgress status={job.status} onCancel={job.cancel} />
          ) : (
            <FileDrop accept={IMAGE_TYPES} hint="Foto JPG, PNG, atau WebP. Wajah menghadap depan, cahaya rata" onFiles={open} onError={job.setError} />
          )}
          {job.error && (
            <div className="mt-4">
              <ErrorAlert message={job.error} />
            </div>
          )}
        </Card>
      </>
    )

  const cw = work.width * S
  const ch = work.height * S
  const freeColor = bg !== TRANSPARENT && !COLORS.some((c) => c.value === bg)
  const longSide = Math.max(work.width, work.height)
  const tierPx = TIERS.map((t) => Math.min(t.side, longSide))
  const canUndo = history.current.length > 0

  return (
    <>
      <ToolHeader title={title} desc={desc} />
      <div className="grid gap-4 lg:grid-cols-2 lg:items-start lg:gap-6">
        <Card>
          <CardContent>
            <div
              ref={editor}
              className="relative aspect-[4/3.4] touch-none select-none overflow-hidden rounded-[10px] bg-zinc-900 outline-none focus-visible:ring-2 focus-visible:ring-ring"
              tabIndex={0}
              role="application"
              aria-label="Atur posisi foto: geser, atau pakai tombol panah. Tombol + dan − untuk perbesar."
              onPointerDown={onPointerDown}
              onPointerMove={onPointerMove}
              onPointerUp={onPointerUp}
              onPointerCancel={onPointerUp}
              onPointerEnter={() => (hovering.current = true)}
              onPointerLeave={() => {
                hovering.current = false
                if (cursorEl.current) cursorEl.current.style.opacity = '0'
              }}
              onContextMenu={(e) => e.preventDefault()} // klik kanan dipakai untuk geser
              style={{ cursor: panKey ? 'grab' : painting ? 'none' : 'move' }}
              onKeyDown={(e) => {
                if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
                  e.preventDefault()
                  return undo()
                }
                const step = e.shiftKey ? 20 : 4
                const keys: Record<string, [number, number, number]> = {
                  ArrowLeft: [step, 0, 1],
                  ArrowRight: [-step, 0, 1],
                  ArrowUp: [0, step, 1],
                  ArrowDown: [0, -step, 1],
                  '+': [0, 0, 1.1],
                  '=': [0, 0, 1.1],
                  '-': [0, 0, 1 / 1.1],
                }
                const k = keys[e.key]
                if (!k) return
                e.preventDefault()
                moveBy(...k)
              }}
            >
              {cutout && <div className="absolute" style={{ left, top, width: cw, height: ch, background: bg === TRANSPARENT ? CHECKER : bg }} />}
              <canvas ref={display} className="absolute max-w-none" style={{ left, top, width: cw, height: ch }} />
              {box.w > 0 && crop && (
                <div
                  className="pointer-events-none absolute rounded-[2px] outline outline-2 outline-white"
                  style={{ left: left + crop!.x * S, top: top + crop!.y * S, width: crop!.w * S, height: crop!.h * S, boxShadow: '0 0 0 9999px rgb(0 0 0 / .58)' }}
                >
                  {/* garis bantu sepertiga */}
                  <span className="absolute inset-y-0 left-1/3 w-px bg-white/40" />
                  <span className="absolute inset-y-0 left-2/3 w-px bg-white/40" />
                  <span className="absolute inset-x-0 top-1/3 h-px bg-white/40" />
                  <span className="absolute inset-x-0 top-2/3 h-px bg-white/40" />
                </div>
              )}
              <span className="pointer-events-none absolute left-2.5 top-2.5 rounded-md bg-black/55 px-2 py-0.5 text-[11px] font-semibold text-white">
                {size?.tag ?? 'Ukuran belum benar'}
              </span>
              <span className="pointer-events-none absolute bottom-2.5 left-1/2 flex -translate-x-1/2 items-center gap-1.5 whitespace-nowrap rounded-full bg-black/55 px-2.5 py-0.5 text-[11px] text-white">
                <Move className="size-3" />
                {lens && !painting ? 'Geser tampilan · bingkai tidak berubah' : HINT[painting ? tool : 'geser']}
              </span>
              {painting && (
                <span
                  ref={cursorEl}
                  className={cn('pointer-events-none absolute left-0 top-0 rounded-full border-2 border-white opacity-0 shadow-[0_0_0_1px_rgb(0_0_0/.6)]', softness > 0 && 'border-dashed', panKey && 'hidden')}
                  style={{ width: brush * 2, height: brush * 2 }}
                />
              )}
              {lens && (
                <button
                  type="button"
                  onClick={() => setLens(null)}
                  className="absolute right-2.5 top-2.5 rounded-md bg-black/65 px-2 py-1 text-[11px] font-semibold text-white hover:bg-black/80"
                >
                  {L.toFixed(1).replace('.', ',')}× · Tampilan normal
                </button>
              )}
            </div>

            <div className="mt-3.5 flex items-center gap-2.5">
              <ZoomOut className="size-4 shrink-0 text-muted-foreground" aria-hidden />
              <Slider label="Perbesar" min={100} max={MAX_ZOOM * 100} value={Math.round(view.zoom * 100)} onChange={(v) => moveBy(0, 0, v / 100 / view.zoom)} className="flex-1" />
              <ZoomIn className="size-4 shrink-0 text-muted-foreground" aria-hidden />
              <Button variant="ghost" size="sm" onClick={() => (setView(START), setLens(null))}>
                <RotateCcw />
                Atur ulang
              </Button>
            </div>

            {cutout && (
              <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2.5">
                <div className="inline-flex rounded-lg bg-muted p-1" role="radiogroup" aria-label="Alat">
                  {TOOLS.map(({ id, label, icon: Icon }) => (
                    <button
                      key={id}
                      type="button"
                      role="radio"
                      aria-checked={tool === id}
                      onClick={() => setTool(id)}
                      className={cn(
                        'flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-sm font-medium text-muted-foreground [&_svg]:size-4',
                        tool === id && 'bg-background text-foreground shadow-sm',
                      )}
                    >
                      <Icon />
                      {label}
                    </button>
                  ))}
                </div>
                <div className="flex gap-1">
                  <Button variant="ghost" size="sm" onClick={undo} disabled={!canUndo} title="Urungkan usapan terakhir (Ctrl/⌘+Z)">
                    <Undo2 />
                    Urungkan
                  </Button>
                  <Button variant="ghost" size="sm" onClick={resetBrush} disabled={!canUndo} title="Buang semua usapan kuas, kembali ke hasil AI">
                    <RotateCcw />
                    Reset kuas
                  </Button>
                </div>
                {tool !== 'geser' && (
                  <div className="grid w-full gap-3.5 rounded-lg border bg-muted/40 p-3 sm:grid-cols-3">
                    {[
                      { label: 'Kelembutan', shown: softness ? `${softness}%` : 'Tajam', min: 0, max: 100, value: softness, set: setSoftness },
                      { label: 'Ukuran kuas', shown: `${brush} px`, min: 4, max: 60, value: brush, set: setBrush },
                      { label: 'Perbesar tampilan', shown: `${L.toFixed(1).replace('.', ',')}×`, min: 100, max: MAX_LENS * 100, value: Math.round(L * 100), set: (v: number) => zoomLens(v / 100 / L) },
                    ].map((c) => (
                      <label key={c.label} className="grid gap-2">
                        <span className="flex items-center justify-between text-sm font-medium">
                          {c.label}
                          <span className="rounded-md bg-primary/15 px-1.5 py-0.5 text-xs font-semibold tabular-nums text-primary">{c.shown}</span>
                        </span>
                        <Slider label={c.label} min={c.min} max={c.max} value={c.value} onChange={c.set} />
                      </label>
                    ))}
                  </div>
                )}
              </div>
            )}

            <div className="my-4 border-t" />
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold">Hapus latar belakang</h3>
                <p className="text-xs text-muted-foreground">AI berjalan di perangkat Anda. Pertama kali perlu ±5 detik.</p>
              </div>
              {cutout ? (
                <Button
                  variant="outline"
                  onClick={() => {
                    setOriginal(true)
                    setTool('geser')
                    setLens(null)
                  }}
                  disabled={job.busy}
                >
                  <ImageOff />
                  Pakai latar asli
                </Button>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {matte && (
                    <Button variant="outline" onClick={() => setOriginal(false)} disabled={job.busy}>
                      <Undo2 />
                      Kembalikan hasil tadi
                    </Button>
                  )}
                  <Button variant="outline" onClick={removeBg} disabled={job.busy}>
                    <Sparkles />
                    {matte ? 'Hapus latar ulang' : 'Hapus latar'}
                  </Button>
                </div>
              )}
            </div>
            {!cutout && (
              <div className="mt-3">
                <span className="text-xs font-medium">Ketajaman tepi hapus latar</span>
                <div className="mt-1.5 grid grid-cols-3 gap-2" role="radiogroup" aria-label="Ketajaman tepi hapus latar">
                  {TIERS.map((t, i) => {
                    const same = i > 0 && tierPx[i] === tierPx[i - 1] // foto terlalu kecil untuk tingkat ini
                    const checked = !same && tierPx[i] === Math.min(TIERS[tier].side, longSide)
                    return (
                      <button
                        key={t.label}
                        type="button"
                        role="radio"
                        aria-checked={checked}
                        disabled={same || job.busy}
                        onClick={() => setTier(i)}
                        className={cn(
                          'rounded-md border border-input px-1.5 py-2 text-center transition-colors hover:bg-muted disabled:pointer-events-none disabled:opacity-40',
                          checked && 'border-primary bg-primary/10 ring-1 ring-inset ring-primary',
                        )}
                      >
                        <b className="block text-sm">{t.label}</b>
                        <small className="block text-[11px] text-muted-foreground">
                          {tierPx[i]} px{t.hint && ` · ${t.hint}`}
                        </small>
                      </button>
                    )
                  })}
                </div>
                <p className="mt-1.5 text-xs text-muted-foreground">
                  {tierPx[2] === tierPx[0] ? 'Foto Anda kecil, jadi semua tingkat hasilnya sama.' : 'Makin tinggi, tepi rambut makin tajam, tapi prosesnya lebih lama.'}
                </p>
              </div>
            )}
            {cutout && (
              <Alert variant="success" className="mt-3">
                <CircleCheck />
                <AlertDescription>
                  <b>Latar sudah dihapus</b> dan kini transparan. Pilih warna latar yang diminta, atau biarkan transparan (PNG). Masih ada sisa di rambut atau telinga? Pakai kuas <b>Hapus</b>; terhapus kebanyakan? Pakai <b>Pulihkan</b>. Salah usap? Tekan <b>Urungkan</b>.
                </AlertDescription>
              </Alert>
            )}
            <div className="mt-4 flex items-center justify-between gap-3 text-xs text-muted-foreground">
              <span className="min-w-0 truncate">{file.name}</span>
              <PickButton label="Ganti foto" accept={IMAGE_TYPES} hint="Foto JPG, PNG, atau WebP" onFiles={open} onError={job.setError} />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent>
            <div className="mb-2 flex items-center justify-between gap-2">
              <span className="text-[13px] font-medium">Ukuran pas foto</span>
              <Badge variant="cm">cm · sentimeter</Badge>
            </div>
            <div className="grid grid-cols-3 gap-2">
              {CM_SIZES.map((s) => (
                <SizeButton key={s.id} size={s} active={sizeId === s.id} onClick={() => setSizeId(s.id)} />
              ))}
            </div>
            <div className="mb-2 mt-4 flex items-center justify-between gap-2">
              <span className="text-[13px] font-medium">Ukuran cetak foto</span>
              <Badge variant="inch">in · inci</Badge>
            </div>
            <div className="grid grid-cols-3 gap-2">
              {INCH_SIZES.map((s) => (
                <SizeButton key={s.id} size={s} active={sizeId === s.id} onClick={() => setSizeId(s.id)} />
              ))}
            </div>
            <p className="mt-2 text-xs text-muted-foreground">1 inci = 2,54 cm. Ukuran inci biasa dipakai studio cetak foto.</p>
            <details className="mt-2.5" open={sizeId === 'custom' || undefined}>
              <summary className="cursor-pointer text-xs font-medium">Ukuran sendiri</summary>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <Input className="w-20" inputMode="decimal" aria-label="Lebar" value={custom.w} onChange={(e) => (setCustom({ ...custom, w: e.target.value }), setSizeId('custom'))} />
                <span className="text-muted-foreground">×</span>
                <Input className="w-20" inputMode="decimal" aria-label="Tinggi" value={custom.h} onChange={(e) => (setCustom({ ...custom, h: e.target.value }), setSizeId('custom'))} />
                <NativeSelect
                  className="w-20"
                  aria-label="Satuan"
                  value={custom.unit}
                  onChange={(e) => (setCustom({ ...custom, unit: e.target.value as 'cm' | 'px' }), setSizeId('custom'))}
                >
                  <option value="cm">cm</option>
                  <option value="px">px</option>
                </NativeSelect>
                <Button variant={sizeId === 'custom' ? 'default' : 'outline'} size="sm" onClick={() => setSizeId('custom')}>
                  Pakai
                </Button>
              </div>
              {sizeId === 'custom' && (
                <p className={cn('mt-1.5 text-xs', typeof customResult === 'string' ? 'text-destructive' : 'text-muted-foreground')}>
                  {typeof customResult === 'string' ? customResult : `${customResult.sub} pada 300 DPI`}
                </p>
              )}
            </details>

            <div className="my-4 border-t" />
            <span className="mb-2 block text-[13px] font-medium">Warna latar</span>
            <div className="flex flex-wrap gap-3.5" role="radiogroup" aria-label="Warna latar">
              {COLORS.map((c) => (
                <button key={c.value} type="button" role="radio" aria-checked={bg === c.value} onClick={() => setBg(c.value)} className="grid justify-items-center gap-1 text-xs">
                  <span
                    className={cn('size-9 rounded-full border border-black/15', bg === c.value && 'ring-2 ring-primary ring-offset-2 ring-offset-background')}
                    style={{ background: c.value }}
                  />
                  {c.label}
                </button>
              ))}
              <button
                type="button"
                role="radio"
                aria-checked={bg === TRANSPARENT}
                onClick={() => setBg(TRANSPARENT)}
                disabled={!cutout}
                className="grid justify-items-center gap-1 text-xs disabled:opacity-40"
              >
                <span
                  className={cn('size-9 rounded-full border border-black/15', bg === TRANSPARENT && 'ring-2 ring-primary ring-offset-2 ring-offset-background')}
                  style={{ background: CHECKER }}
                />
                Transparan
              </button>
              <label className="grid cursor-pointer justify-items-center gap-1 text-xs">
                <span
                  className={cn('relative size-9 overflow-hidden rounded-full border border-black/15', freeColor && 'ring-2 ring-primary ring-offset-2 ring-offset-background')}
                  style={{ background: freeColor ? bg : 'conic-gradient(#ef4444,#f59e0b,#22c55e,#3b82f6,#a855f7,#ef4444)' }}
                >
                  <input
                    type="color"
                    value={freeColor ? bg : '#2e7d32'}
                    onChange={(e) => setBg(e.target.value)}
                    aria-label="Warna bebas"
                    className="absolute inset-0 cursor-pointer opacity-0"
                  />
                </span>
                Bebas
              </label>
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <label htmlFor="kode-warna" className="text-sm font-medium">
                Kode warna
              </label>
              <span className="size-7 shrink-0 rounded-md border border-black/15" style={{ background: parseHex(hexText) ?? CHECKER }} aria-hidden />
              <Input
                id="kode-warna"
                className="h-8 w-28 font-mono uppercase"
                value={hexText}
                maxLength={7}
                spellCheck={false}
                autoComplete="off"
                placeholder="#1565C0"
                aria-invalid={!parseHex(hexText)}
                onChange={(e) => {
                  setHexText(e.target.value)
                  const hex = parseHex(e.target.value)
                  if (hex) setBg(hex)
                }}
              />
              <span className={cn('text-xs', parseHex(hexText) ? 'text-muted-foreground' : 'text-destructive')}>
                {parseHex(hexText) ? 'Tempel kode dari syarat lamaran, mis. #1565C0' : 'Format: # lalu 6 angka/huruf 0–9, A–F'}
              </span>
            </div>
            {!cutout && <p className="mt-2 text-xs text-muted-foreground">Warna latar dan Transparan aktif setelah latar dihapus.</p>}

            <div className="my-4 border-t" />
            {!pxFixed && size && (
              <div className="mb-4">
                <span className="mb-2 block text-[13px] font-medium">Resolusi file</span>
                <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Resolusi file">
                  {OUT_TIERS.map((t, i) => {
                    const o = outs[i]
                    const same = i > 0 && o?.w === outs[i - 1]?.w // foto terlalu kecil untuk tingkat ini
                    const checked = !same && o?.w === out?.w
                    return (
                      <button
                        key={t.label}
                        type="button"
                        role="radio"
                        aria-checked={checked}
                        disabled={same}
                        onClick={() => setOutTier(i)}
                        className={cn(
                          'rounded-md border border-input px-1.5 py-2 text-center transition-colors hover:bg-muted disabled:pointer-events-none disabled:opacity-40',
                          checked && 'border-primary bg-primary/10 ring-1 ring-inset ring-primary',
                        )}
                      >
                        <b className="block text-sm">{t.label}</b>
                        <small className="block text-[11px] text-muted-foreground">{o ? `${o.dpi} DPI · ${o.w}×${o.h}` : '—'}</small>
                      </button>
                    )
                  })}
                </div>
                <p className="mt-1.5 text-xs text-muted-foreground">
                  Ukuran cetak tetap {size.tag}. Makin tinggi makin jernih, tapi file lebih besar.
                  {outs[2] && outs[2].w === outs[0]?.w ? ' Foto Anda kecil (atau diperbesar di bingkai), jadi hanya Standar.' : ''}
                </p>
              </div>
            )}
            <div className="flex items-center gap-4">
              <canvas
                ref={mini}
                className="shrink-0 rounded-[3px] shadow-sm ring-1 ring-black/10"
                style={{ background: fill === TRANSPARENT ? CHECKER : undefined }}
                aria-label="Pratinjau pas foto"
                role="img"
              />
              <div className="min-w-0">
                <b>{size?.tag ?? '—'}</b>
                <div className="text-xs text-muted-foreground">{out ? `${out.w}×${out.h} px · ${out.dpi} DPI · ${png ? 'PNG' : 'JPG'}` : 'Perbaiki ukuran sendiri dulu'}</div>
                <label className="mt-1.5 flex items-center gap-2 text-xs">
                  Format
                  <NativeSelect className="h-7 w-auto px-1.5 text-xs" value={png ? 'png' : 'jpg'} onChange={(e) => setFormat(e.target.value as 'jpg' | 'png')} aria-label="Format file">
                    <option value="jpg" disabled={fill === TRANSPARENT}>
                      JPG
                    </option>
                    <option value="png">PNG</option>
                  </NativeSelect>
                </label>
                <label className="mt-1.5 flex items-center gap-2 text-xs">
                  Maks.
                  <NativeSelect
                    className="h-7 w-auto px-1.5 text-xs"
                    value={png ? 0 : limit}
                    onChange={(e) => setLimit(+e.target.value)}
                    disabled={png}
                    aria-label="Ukuran file maksimal"
                  >
                    {LIMITS.map((l) => (
                      <option key={l.bytes} value={l.bytes}>
                        {l.label}
                      </option>
                    ))}
                  </NativeSelect>
                </label>
                {png && (
                  <p className="mt-1 text-[11px] text-muted-foreground">
                    {fill === TRANSPARENT ? 'Latar transparan hanya bisa PNG. ' : ''}Batas ukuran hanya untuk JPG.
                  </p>
                )}
              </div>
            </div>

            {job.status ? (
              <div className="mt-4">
                <JobProgress status={job.status} onCancel={job.cancel} />
              </div>
            ) : (
              <div className="mt-4 flex flex-wrap gap-2">
                <Button className="flex-1" onClick={download} disabled={!size}>
                  <Download />
                  Unduh pas foto
                </Button>
                <Button
                  variant="outline"
                  className="flex-1"
                  onClick={downloadSheet}
                  disabled={!size || sheetCount < 2}
                  title={sheetCount < 2 ? 'Ukuran ini terlalu besar untuk lembar 4R' : undefined}
                >
                  <ImageUp />
                  Lembar cetak 4R{sheetCount >= 2 ? ` (${sheetCount} foto)` : ''}
                </Button>
              </div>
            )}
            <div className="mt-3 space-y-3 empty:hidden">
              <ErrorAlert message={job.error} />
              {note && !job.error && (
                <Alert variant="success">
                  <CircleCheck />
                  <AlertDescription>{note}</AlertDescription>
                </Alert>
              )}
            </div>
          </CardContent>
        </Card>
      </div>
    </>
  )
}
