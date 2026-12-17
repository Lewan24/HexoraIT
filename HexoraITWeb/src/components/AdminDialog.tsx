import { useEffect, useRef, type ReactNode } from 'react'
import { X } from 'lucide-react'
import { tr } from '../i18n'

export default function AdminDialog({ title, close, busy, error, children }: {
  title: string; close: () => void; busy: boolean; error?: string | null; children: ReactNode
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => { ref.current?.showModal() }, [])
  return <dialog ref={ref} aria-labelledby="admin-dialog-heading" onCancel={e => { if (busy) e.preventDefault() }} onClose={close}
    className="audit-dialog rounded-2xl border border-edge-strong bg-navy-800 p-0 text-ink-primary shadow-2xl">
    <header className="audit-hero flex items-center justify-between gap-3 p-5 border-b border-edge-subtle">
      <h2 id="admin-dialog-heading" className="text-lg font-semibold">{title}</h2>
      <button disabled={busy} onClick={close} className="p-2 rounded-lg hover:bg-navy-700" aria-label={tr('Close')}><X size={18}/></button>
    </header>
    <div className="p-5 space-y-4 text-sm">
      {error && <p role="alert" className="text-red-400">{error}</p>}
      {children}
    </div>
  </dialog>
}
