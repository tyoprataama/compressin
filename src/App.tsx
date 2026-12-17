import { lazy, Suspense } from 'react'
import { HashRouter, Route, Routes } from 'react-router'
import { Layout } from '@/components/Layout'
import Home from '@/pages/Home'
import Soon from '@/pages/Soon'
import { TOOLS } from '@/tools'

// Tiap alat dimuat terpisah supaya halaman utama tetap ringan.
const pages: Record<string, React.LazyExoticComponent<() => JSX.Element>> = {
  '/kompres': lazy(() => import('@/pages/Compress')),
}

export default function App() {
  return (
    <HashRouter>
      <Routes>
        <Route element={<Layout />}>
          <Route index element={<Home />} />
          {TOOLS.map((t) => {
            const Page = pages[t.path]
            return (
              <Route
                key={t.path}
                path={t.path}
                element={
                  Page ? (
                    <Suspense fallback={<p className="text-sm text-muted-foreground">Memuat…</p>}>
                      <Page />
                    </Suspense>
                  ) : (
                    <Soon path={t.path} />
                  )
                }
              />
            )
          })}
          <Route path="*" element={<Home />} />
        </Route>
      </Routes>
    </HashRouter>
  )
}
