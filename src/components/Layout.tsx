import { useState } from 'react'
import { Link, Outlet } from 'react-router'
import { Moon, Shrink, Sun } from 'lucide-react'
import { Button } from '@/components/ui/button'

function ThemeToggle() {
  const [dark, setDark] = useState(() => document.documentElement.classList.contains('dark'))
  return (
    <Button
      variant="ghost"
      size="icon"
      aria-label={dark ? 'Ganti ke tema terang' : 'Ganti ke tema gelap'}
      title="Ganti tema"
      onClick={() => {
        const next = !dark
        document.documentElement.classList.toggle('dark', next)
        localStorage.setItem('tema', next ? 'gelap' : 'terang')
        setDark(next)
      }}
    >
      {dark ? <Sun /> : <Moon />}
    </Button>
  )
}

export function Layout() {
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="sticky top-0 z-20 border-b bg-background/85 backdrop-blur">
        <div className="container flex h-14 items-center gap-3">
          <Link to="/" className="flex items-center gap-2 text-base font-bold tracking-tight">
            <span className="grid size-7 place-items-center rounded-[7px] bg-primary text-primary-foreground">
              <Shrink className="size-4" />
            </span>
            Compressin
          </Link>
          <span className="flex-1" />
          <ThemeToggle />
        </div>
      </header>
      <main className="container flex-1 pb-12 pt-6 md:pb-16 md:pt-10">
        <Outlet />
      </main>
      <footer className="border-t py-5 text-xs text-muted-foreground">
        <div className="container flex flex-wrap justify-between gap-x-4 gap-y-2">
          <span>Compressin · Semua proses terjadi di perangkat Anda</span>
          <a className="hover:text-foreground hover:underline" href="https://github.com/tyoprataama/compressin" target="_blank" rel="noreferrer">
            Kode sumber
          </a>
        </div>
      </footer>
    </div>
  )
}
