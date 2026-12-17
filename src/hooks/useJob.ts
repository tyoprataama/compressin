import { useCallback, useEffect, useRef, useState } from 'react'
import { isAbort, toMessage } from '@/lib/errors'

export type JobStatus = { text: string; percent: number }

/** Menjalankan proses panjang yang bisa dibatalkan, dengan progres dan pesan galat yang ramah. */
export function useJob() {
  const ctrl = useRef<AbortController | null>(null)
  const [status, setStatus] = useState<JobStatus | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => () => ctrl.current?.abort(), [])

  const run = useCallback(async <T,>(fn: (signal: AbortSignal, progress: (s: JobStatus) => void) => Promise<T>): Promise<T | undefined> => {
    ctrl.current?.abort()
    const ac = new AbortController()
    ctrl.current = ac
    setError(null)
    setStatus({ text: 'Menyiapkan…', percent: 2 })
    try {
      return await fn(ac.signal, (s) => !ac.signal.aborted && setStatus(s))
    } catch (e) {
      if (!isAbort(e)) setError(toMessage(e))
      return undefined
    } finally {
      if (ctrl.current === ac) {
        ctrl.current = null
        setStatus(null)
      }
    }
  }, [])

  const cancel = useCallback(() => {
    ctrl.current?.abort()
    ctrl.current = null
    setStatus(null)
  }, [])

  return { status, busy: status !== null, error, setError, run, cancel }
}
