/** Semua file hasil diawali "compressin_" (tidak dobel kalau sudah ada). */
export const outName = (name: string) => (name.startsWith('compressin_') ? name : `compressin_${name}`)

export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = outName(filename)
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}
