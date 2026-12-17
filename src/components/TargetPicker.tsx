import { useEffect, useState } from 'react'
import { Input, NativeSelect } from '@/components/ui/input'
import { parseNumber, targetBytes, type SizeUnit } from '@/lib/format'
import { cn } from '@/lib/utils'

export type Target = { value: number; unit: SizeUnit }
const PRESETS: Target[] = [
  { value: 100, unit: 'KB' },
  { value: 200, unit: 'KB' },
  { value: 500, unit: 'KB' },
  { value: 1, unit: 'MB' },
  { value: 2, unit: 'MB' },
]
const KEY = 'targetTerakhir'

export const targetLabel = (t: Target) => `${t.value.toLocaleString('id-ID')} ${t.unit}`
export const toBytes = (t: Target) => targetBytes(t.value, t.unit)

/** Target terakhir disimpan di localStorage (preferensi kecil, bukan file). */
export function loadTarget(): Target {
  try {
    const t = JSON.parse(localStorage.getItem(KEY) ?? '')
    if (t && parseNumber(String(t.value)) && (t.unit === 'KB' || t.unit === 'MB')) return t
  } catch {}
  return PRESETS[2]
}

export function TargetPicker({ value, onChange, disabled }: { value: Target; onChange: (t: Target) => void; disabled?: boolean }) {
  const isPreset = PRESETS.some((p) => p.value === value.value && p.unit === value.unit)
  const [text, setText] = useState(isPreset ? '' : String(value.value).replace('.', ','))
  const [unit, setUnit] = useState<SizeUnit>(isPreset ? 'KB' : value.unit)

  useEffect(() => localStorage.setItem(KEY, JSON.stringify(value)), [value])

  const custom = (t: string, u: SizeUnit) => {
    setText(t)
    setUnit(u)
    const v = parseNumber(t)
    if (v && targetBytes(v, u) >= 1000) onChange({ value: v, unit: u })
  }

  return (
    <div>
      <div className="flex flex-wrap gap-2" role="group" aria-label="Target ukuran">
        {PRESETS.map((p) => {
          const on = p.value === value.value && p.unit === value.unit
          return (
            <button
              key={targetLabel(p)}
              type="button"
              disabled={disabled}
              aria-pressed={on}
              onClick={() => {
                setText('')
                onChange(p)
              }}
              className={cn(
                'h-9 rounded-md border border-input px-3.5 text-sm font-medium transition-colors hover:bg-accent disabled:opacity-50',
                on && 'border-primary bg-primary/10 text-primary shadow-[inset_0_0_0_1px_hsl(var(--primary))] hover:bg-primary/10',
              )}
            >
              {targetLabel(p)}
            </button>
          )
        })}
      </div>
      <label htmlFor="target-custom" className="mb-1.5 mt-3.5 block text-[13px] font-medium">
        Atau ketik sendiri
      </label>
      <div className="flex gap-2">
        <Input
          id="target-custom"
          inputMode="decimal"
          placeholder="mis. 350"
          value={text}
          disabled={disabled}
          onChange={(e) => custom(e.target.value, unit)}
          aria-invalid={text !== '' && !parseNumber(text)}
        />
        <NativeSelect className="w-[84px] shrink-0" value={unit} disabled={disabled} aria-label="Satuan" onChange={(e) => custom(text, e.target.value as SizeUnit)}>
          <option>KB</option>
          <option>MB</option>
        </NativeSelect>
      </div>
      {text !== '' && !parseNumber(text) && <p className="mt-1.5 text-xs text-destructive">Masukkan angka, mis. 350 atau 1,5.</p>}
    </div>
  )
}
