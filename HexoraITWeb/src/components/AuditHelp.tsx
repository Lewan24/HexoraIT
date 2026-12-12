import { Info } from 'lucide-react'
import { tr } from '../i18n'

export default function AuditHelp({ label, hint }: { label: string; hint: string }) {
  return <details className="relative inline-block text-sm font-normal text-ink-muted open:z-20"
    onToggle={event => {
      const root = event.currentTarget
      const popup = root.querySelector('p')
      if (!root.open || !popup) return
      const { left } = root.getBoundingClientRect()
      popup.style.left = Math.max(8, Math.min(left, window.innerWidth - popup.offsetWidth - 8)) - left + 'px'
    }}>
    <summary className="flex min-h-8 min-w-8 cursor-pointer list-none items-center justify-center rounded-full hover:bg-navy-700 focus-visible:outline-2 focus-visible:outline-blue-400 [&::-webkit-details-marker]:hidden"
      aria-label={tr('Help for {{field}}', { field: tr(label) })} title={tr(hint)}>
      <Info size={16} aria-hidden="true" />
    </summary>
    <p className="absolute left-0 top-full z-20 mt-1 w-56 max-w-[65vw] rounded-lg border border-edge-default bg-navy-900 p-3 text-start leading-relaxed text-ink-primary shadow-lg">
      {tr(hint)}
    </p>
  </details>
}
