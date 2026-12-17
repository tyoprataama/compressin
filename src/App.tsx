import { lazy, Suspense, type ReactNode } from 'react'
import { HashRouter, Route, Routes } from 'react-router'
import { Layout } from '@/components/Layout'
import Home from '@/pages/Home'
import Soon from '@/pages/Soon'
import { TOOLS } from '@/tools'

// Tiap alat dimuat terpisah supaya halaman utama tetap ringan.
const Compress = lazy(() => import('@/pages/Compress'))
const Merge = lazy(() => import('@/pages/Merge'))
const Split = lazy(() => import('@/pages/Split'))
const Organize = lazy(() => import('@/pages/Organize'))
const ImagesToPdf = lazy(() => import('@/pages/ImagesToPdf'))
const PdfToImages = lazy(() => import('@/pages/PdfToImages'))
const Sign = lazy(() => import('@/pages/Sign'))
const PasFoto = lazy(() => import('@/pages/PasFoto'))

const pages: Record<string, ReactNode> = {
  '/kompres': <Compress />,
  '/gabung': <Merge />,
  '/pisah': <Split />,
  '/susun': <Organize key="susun" mode="susun" />,
  '/putar': <Organize key="putar" mode="putar" />,
  '/jpg-ke-pdf': <ImagesToPdf />,
  '/pdf-ke-jpg': <PdfToImages />,
  '/tanda-tangan': <Sign />,
  '/pas-foto': <PasFoto />,
}

export default function App() {
  return (
    <HashRouter>
      <Routes>
        <Route element={<Layout />}>
          <Route index element={<Home />} />
          {TOOLS.map((t) => (
            <Route
              key={t.path}
              path={t.path}
              element={<Suspense fallback={<p className="text-sm text-muted-foreground">Memuat…</p>}>{pages[t.path] ?? <Soon path={t.path} />}</Suspense>}
            />
          ))}
          <Route path="*" element={<Home />} />
        </Route>
      </Routes>
    </HashRouter>
  )
}
