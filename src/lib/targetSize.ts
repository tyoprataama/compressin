export type Attempt = { quality: number; scale: number }
export type Encoded<T> = { size: number; value: T }
export type Tried<T> = Encoded<T> & Attempt
export type FitResult<T> = { ok: true; best: Tried<T>; tries: number } | { ok: false; smallest: Tried<T>; tries: number }

export type FitOptions = {
  minQuality?: number
  maxQuality?: number
  /** Jumlah langkah pencarian biner kualitas per resolusi. */
  qualitySteps?: number
  startScale?: number
  minScale?: number
  signal?: AbortSignal
  onTry?: (tries: number, attempt: Attempt) => void
}

/**
 * Cari hasil kualitas terbaik yang ukurannya ≤ target.
 * Coba kualitas tertinggi dulu; kalau kebesaran, cari biner di antara kualitas min–maks;
 * kalau kualitas minimum pun kebesaran, kecilkan resolusi lalu ulangi.
 * Hasil `ok` dijamin tidak melebihi target; kalau mustahil, kembalikan hasil terkecil.
 */
export async function fitToTarget<T>(
  encode: (a: Attempt) => Promise<Encoded<T>>,
  target: number,
  opts: FitOptions = {},
): Promise<FitResult<T>> {
  const { minQuality = 0.45, maxQuality = 0.92, qualitySteps = 6, startScale = 1, minScale = 0.05, signal, onTry } = opts
  let tries = 0
  let smallest: Tried<T> | undefined

  const run = async (quality: number, scale: number): Promise<Tried<T>> => {
    signal?.throwIfAborted()
    tries++
    onTry?.(tries, { quality, scale })
    const r = await encode({ quality, scale })
    const t = { ...r, quality, scale }
    if (!smallest || t.size < smallest.size) smallest = t
    return t
  }

  let scale = Math.max(minScale, startScale)
  for (;;) {
    const high = await run(maxQuality, scale)
    if (high.size <= target) return { ok: true, best: high, tries }

    const low = await run(minQuality, scale)
    if (low.size <= target) {
      let best = low
      let lo = minQuality
      let hi = maxQuality
      for (let i = 0; i < qualitySteps; i++) {
        const mid = (lo + hi) / 2
        const t = await run(mid, scale)
        if (t.size <= target) {
          best = t
          lo = mid
        } else hi = mid
      }
      return { ok: true, best, tries }
    }

    if (scale <= minScale) return { ok: false, smallest: smallest!, tries }
    // Ukuran kira-kira sebanding jumlah piksel, jadi skala ~ akar rasio; turunkan minimal 10%.
    scale = Math.max(minScale, Math.min(scale * 0.9, scale * Math.sqrt(target / low.size) * 0.95))
  }
}
