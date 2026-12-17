const num = (v: number, digits: number) => v.toLocaleString('id-ID', { maximumFractionDigits: digits })

/** Tampilan ukuran file gaya Windows (1 KB = 1024 byte), mis. "3,2 MB". */
export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${num(bytes / 1024, bytes < 10 * 1024 ? 1 : 0)} KB`
  return `${num(bytes / (1024 * 1024), 1)} MB`
}

export type SizeUnit = 'KB' | 'MB'

/**
 * Target ukuran dalam byte. Sengaja pakai 1 KB = 1000 byte: lebih ketat dari 1024,
 * jadi lolos di formulir yang menghitung dengan cara mana pun.
 */
export function targetBytes(value: number, unit: SizeUnit): number {
  return Math.floor(value * (unit === 'MB' ? 1_000_000 : 1_000))
}

/** "350" / "1,5" dari kolom isian → angka, atau null kalau tidak valid. */
export function parseNumber(text: string): number | null {
  const v = Number(text.trim().replace(',', '.'))
  return Number.isFinite(v) && v > 0 ? v : null
}

export function baseName(name: string): string {
  return name.replace(/\.[^.]+$/, '') || 'file'
}
