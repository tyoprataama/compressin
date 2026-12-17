// Perapian hasil AI hapus latar. Warna 0–1; gambar RGB disimpan berselang (r,g,b,r,g,b,…).

/** Rata-rata kotak (2r+1)×(2r+1), tepi dipotong. Jumlah berjalan → cepat berapa pun r. */
export function boxMean(src: Float32Array, w: number, h: number, r: number): Float32Array {
  const tmp = new Float32Array(w * h)
  const out = new Float32Array(w * h)
  for (let y = 0; y < h; y++) {
    const row = y * w
    let sum = 0
    for (let x = 0; x <= Math.min(r, w - 1); x++) sum += src[row + x]
    for (let x = 0; x < w; x++) {
      tmp[row + x] = sum / (Math.min(w - 1, x + r) - Math.max(0, x - r) + 1)
      if (x + r + 1 < w) sum += src[row + x + r + 1]
      if (x - r >= 0) sum -= src[row + x - r]
    }
  }
  for (let x = 0; x < w; x++) {
    let sum = 0
    for (let y = 0; y <= Math.min(r, h - 1); y++) sum += tmp[y * w + x]
    for (let y = 0; y < h; y++) {
      out[y * w + x] = sum / (Math.min(h - 1, y + r) - Math.max(0, y - r) + 1)
      if (y + r + 1 < h) sum += tmp[(y + r + 1) * w + x]
      if (y - r >= 0) sum -= tmp[(y - r) * w + x]
    }
  }
  return out
}

/** Rata-rata warna lokal hanya dari piksel berbobot 1; `count` = porsi piksel itu di jendela. */
function localColor(I: Float32Array, weight: Float32Array, w: number, h: number, r: number) {
  const n = w * h
  const count = boxMean(weight, w, h, r)
  const sums = [0, 1, 2].map((k) => {
    const c = new Float32Array(n)
    for (let i = 0; i < n; i++) c[i] = I[i * 3 + k] * weight[i]
    return boxMean(c, w, h, r)
  })
  return { count, at: (i: number, k: number) => sums[k][i] / count[i] }
}

const smooth = (lo: number, hi: number, v: number) => {
  const t = Math.min(1, Math.max(0, (v - lo) / (hi - lo)))
  return t * t * (3 - 2 * t)
}

const median = (a: number[]) => {
  const s = [...a].sort((x, y) => x - y)
  return s[Math.floor(s.length / 2)]
}

/**
 * Warna latar dari tepi atas, kiri, dan kanan foto (bawah biasanya badan).
 * `spread` = median jarak warna ke warna latar; kecil berarti latar polos (khas pas foto).
 */
export function borderBackground(I: Float32Array, w: number, h: number) {
  const m = Math.max(2, Math.round(Math.min(w, h) * 0.03))
  const step = Math.max(1, Math.floor((2 * h * m + w * m) / 6000))
  const idx: number[] = []
  let n = 0
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) if ((y < m || x < m || x >= w - m) && n++ % step === 0) idx.push(y * w + x)
  const color = [0, 1, 2].map((k) => median(idx.map((i) => I[i * 3 + k])))
  const spread = median(idx.map((i) => Math.hypot(I[i * 3] - color[0], I[i * 3 + 1] - color[1], I[i * 3 + 2] - color[2])))
  return { color, spread }
}

/**
 * Rapikan masker AI `p` (0–1) memakai warna foto `I`. `band` = lebar pita tepi (px).
 * - Jauh di dalam orang: ikut AI (andal; bibir merah tetap aman).
 * - Latar polos (khas pas foto): di sekitar orang, yang warnanya mirip latar dibuang dan yang berbeda
 *   dipertahankan. Ini menghapus sisa latar di rambut/telinga dan menambal lubang AI di jas gelap.
 * - Latar ramai: ikut AI.
 * Warna tepi juga dibersihkan dari campuran latar lama: dari I = α·F + (1−α)·B → F = (I − (1−α)·B)/α.
 */
export function refineMatte(I: Float32Array, p: Float32Array, w: number, h: number, band: number) {
  const n = w * h
  const hard = new Float32Array(n)
  for (let i = 0; i < n; i++) hard[i] = p[i] > 0.5 ? 1 : 0
  const near = boxMean(hard, w, h, band)
  const zoneMean = boxMean(hard, w, h, Math.round(Math.max(w, h) * 0.06)) // sekitar orang
  const inner = new Float32Array(n)
  for (let i = 0; i < n; i++) inner[i] = near[i] > 0.999 ? 1 : 0
  const F = localColor(I, inner, w, h, band * 3) // warna orang di dekatnya (untuk helai rambut)

  const bg = borderBackground(I, w, h)
  const plain = bg.spread < 0.08
  const lo = Math.max(0.08, bg.spread * 3)
  const B = bg.color

  const alpha = new Float32Array(n)
  const mixes = new Float32Array(n).fill(-1) // porsi orang dalam warna piksel, -1 = tidak dihitung
  for (let i = 0; i < n; i++) {
    let a: number
    if (inner[i]) a = 1
    else if (plain && zoneMean[i] > 0) {
      const d = Math.hypot(I[i * 3] - B[0], I[i * 3 + 1] - B[1], I[i * 3 + 2] - B[2])
      a = smooth(lo, lo + 0.27, d)
      if (F.count[i] > 0) {
        const fd = Math.hypot(F.at(i, 0) - B[0], F.at(i, 1) - B[1], F.at(i, 2) - B[2])
        if (fd > lo + 0.1) {
          mixes[i] = Math.min(1, d / fd)
          a = Math.max(a, mixes[i])
        }
      }
    } else a = Math.min(1, Math.max(0, (p[i] - 0.04) / 0.92))
    alpha[i] = a
  }

  // Bersihkan warna hanya di piksel yang menempel ke latar (tepi sungguhan), bukan bagian dalam telinga.
  const isBg = new Float32Array(n)
  for (let i = 0; i < n; i++) isBg[i] = alpha[i] < 0.5 ? 1 : 0
  const touchesBg = boxMean(isBg, w, h, Math.max(2, Math.round(band / 4)))

  const fg = new Float32Array(n * 3)
  for (let i = 0; i < n; i++) {
    const m = mixes[i] >= 0 ? mixes[i] : alpha[i]
    const edge = plain && touchesBg[i] > 0 && m < 0.98 && alpha[i] > 0.02 && F.count[i] > 0
    for (let k = 0; k < 3; k++) {
      const v = I[i * 3 + k]
      if (!edge) {
        fg[i * 3 + k] = v
        continue
      }
      const near = F.at(i, k) // warna orang di dekatnya
      const solved = (v - (1 - m) * B[k]) / Math.max(m, 0.05)
      // Hasil harus di antara warna asli dan warna orang di dekatnya: tidak bisa kebablasan jadi biru kehijauan.
      fg[i * 3 + k] = Math.min(Math.max(v, near), Math.max(Math.min(v, near), solved))
    }
  }
  return { alpha, fg, plain }
}
