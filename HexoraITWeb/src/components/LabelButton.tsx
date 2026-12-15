import { useState } from 'react'
import { QrCode } from 'lucide-react'
import { useApp } from '../context/useApp'
import { tr } from '../i18n'
import type { Asset } from '../api/types'

export default function LabelButton({ devices, compact = false }: { devices: Asset[]; compact?: boolean }) {
  const { currentOrg, inventory, toast, canRead } = useApp()
  const [busy, setBusy] = useState(false)
  const title = tr(compact ? 'QR label PDF' : 'QR labels PDF')
  async function print() {
    if (!currentOrg || !devices.length || busy) return
    setBusy(true)
    try {
      if (devices.length > 200) { toast(tr('Select up to 200 devices.'), 'error'); return }
      const numbers = new Map(inventory.filter(e => canRead('inventory', e.id)).flatMap(e => e.assetIds.map(id => [id, e.number] as const)))
      const { labels } = await import('../lib/assetLabels')
      await labels(currentOrg.id, devices.map(a => ({ id: a.id, name: a.name, number: numbers.get(a.id) })))
    } catch { toast(tr('Could not generate labels.'), 'error') } finally { setBusy(false) }
  }
  return <button aria-label={title} title={title} disabled={busy} onClick={print}
    className="flex items-center gap-2 rounded-lg border border-edge-default bg-navy-800 p-2 text-xs text-ink-secondary hover:bg-navy-700 disabled:opacity-50">
    <QrCode size={16} />{!compact && (busy ? tr('Loading…') : title)}
  </button>
}
