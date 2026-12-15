import type { AssetStatus } from '../api/types'
import { tr, useLocale } from '../i18n'

const STATUS_STYLES: Record<AssetStatus, string> = {
  online: 'bg-green-500/15 text-green-400 border-green-500/30',
  offline: 'bg-navy-500/20 text-ink-secondary border-edge-default',
  damaged: 'bg-red-500/15 text-red-400 border-red-500/30',
  repair: 'bg-blue-500/15 text-blue-400 border-blue-500/30',
  maintenance: 'bg-orange-500/15 text-orange-400 border-orange-500/30',
  unknown: 'bg-navy-500/20 text-ink-muted border-edge-default',
}

export default function AssetStatusBadge({ status }: { status: AssetStatus }) {
  useLocale()
  return (
    <span className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10px] font-mono border ${STATUS_STYLES[status]}`}>
      <span className="size-1.5 shrink-0 rounded-full bg-current" />
      {tr('asset-status-' + status)}
    </span>
  )
}
