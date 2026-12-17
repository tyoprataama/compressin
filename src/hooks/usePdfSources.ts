import { useCallback, useEffect, useRef, useState } from 'react'
import type { PDFDocument } from 'pdf-lib'
import { closePdf, loadPdf, openPdf, pageThumbUrl, readPdfFile, type PdfjsDoc } from '@/lib/pdf'

export type PdfSource = { name: string; size: number; lib: PDFDocument; view: PdfjsDoc; pages: number }
export const thumbKey = (src: number, index: number) => `${src}:${index}`

/**
 * PDF yang dibuka pengguna (pdf-lib untuk diubah, pdf.js untuk ditampilkan),
 * plus gambar mini halaman yang dibuat satu per satu di latar.
 */
export function usePdfSources(thumbs: 'all' | 'first' | 'none' = 'all') {
  const [sources, setSources] = useState<PdfSource[]>([])
  const [urls, setUrls] = useState<Record<string, string>>({})
  const done = useRef(new Set<string>())
  const alive = useRef(true)
  const all = useRef<PdfSource[]>([])
  const allUrls = useRef<string[]>([])

  useEffect(() => {
    alive.current = true
    return () => {
      alive.current = false
      all.current.forEach((s) => closePdf(s.view))
      allUrls.current.forEach((u) => URL.revokeObjectURL(u))
    }
  }, [])

  /** Buka file PDF; galat (rusak/bersandi) dilempar ke pemanggil. */
  const add = useCallback(async (files: File[]) => {
    const added: PdfSource[] = []
    for (const f of files) {
      const bytes = await readPdfFile(f)
      const lib = await loadPdf(bytes)
      const view = await openPdf(bytes)
      added.push({ name: f.name, size: f.size, lib, view, pages: view.numPages })
    }
    all.current.push(...added)
    setSources((s) => [...s, ...added])
    return added
  }, [])

  useEffect(() => {
    if (thumbs === 'none') return
    let stop = false
    ;(async () => {
      for (const [si, s] of sources.entries()) {
        const last = thumbs === 'first' ? 1 : s.pages
        for (let i = 0; i < last; i++) {
          const key = thumbKey(si, i)
          if (stop || !alive.current) return
          if (done.current.has(key)) continue
          done.current.add(key)
          try {
            const url = await pageThumbUrl(s.view, i + 1, 240)
            allUrls.current.push(url)
            if (alive.current) setUrls((u) => ({ ...u, [key]: url }))
          } catch {
            // Halaman yang gagal digambar tetap tampil sebagai kotak kosong.
          }
        }
      }
    })()
    return () => {
      stop = true
    }
  }, [sources, thumbs])

  return { sources, urls, add }
}
