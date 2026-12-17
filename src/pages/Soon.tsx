import { ToolHeader } from '@/components/ToolHeader'
import { TOOLS } from '@/tools'

export default function Soon({ path }: { path: string }) {
  const t = TOOLS.find((x) => x.path === path)!
  return <ToolHeader title={t.title} desc="Alat ini sedang dibuat." />
}
