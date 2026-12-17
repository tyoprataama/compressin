/** Kesalahan yang pesannya aman dan jelas untuk ditampilkan ke pengguna. */
export class UserError extends Error {}

export const MSG = {
  encrypted: 'PDF ini dikunci dengan kata sandi. PDF bersandi belum didukung; buka kuncinya dulu lalu coba lagi.',
  brokenPdf: 'PDF tidak bisa dibuka. File mungkin rusak atau bukan PDF.',
  brokenImage: 'Gambar tidak bisa dibaca. File mungkin rusak atau formatnya tidak didukung (gunakan JPG, PNG, atau WebP).',
  memory: 'Memori perangkat tidak cukup untuk file ini. Coba file yang lebih kecil atau gunakan komputer.',
  tooBig: 'File terlalu besar untuk diproses di perangkat ini (maks. 300 MB).',
}

export const MAX_FILE_BYTES = 300 * 1024 * 1024

export const isAbort = (e: unknown) => e instanceof DOMException && e.name === 'AbortError'

export function toMessage(e: unknown): string {
  if (e instanceof UserError) return e.message
  if (e instanceof RangeError || (e instanceof Error && /memory|allocation|out of memory/i.test(e.message))) return MSG.memory
  console.error(e)
  return 'Terjadi kesalahan saat memproses file. Coba lagi atau gunakan file lain.'
}
