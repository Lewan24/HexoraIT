import { useEffect, useId, useRef, type KeyboardEvent, type ReactNode } from 'react'
import { Ellipsis, X, type LucideIcon } from 'lucide-react'
import { tr } from '../i18n'
import './audit-overlays.css'

export type AuditAction = { label: string; icon: LucideIcon; run: () => void; disabled?: boolean; danger?: boolean }

export function AuditActions({ items, context }: { items: AuditAction[]; context?: string }) {
  const id = useId()
  const menu = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  if (!items.length) return null

  const tab = (event: KeyboardEvent<HTMLDivElement>) => {
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return
    const buttons = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('button:not(:disabled)'))
    if (!buttons.length) return
    event.preventDefault()
    const index = buttons.findIndex(button => button === document.activeElement)
    const next = event.key === 'Home' || index < 0 && event.key === 'ArrowDown' ? 0 :
      event.key === 'End' || index < 0 ? buttons.length - 1 :
      (index + (event.key === 'ArrowDown' ? 1 : -1) + buttons.length) % buttons.length
    buttons[next]?.focus()
  }
  const label = context ? tr('Actions for {{name}}', { name: context }) : tr('More actions')
  return <div className="audit-actions">
    <button ref={trigger} className="audit-icon-button" type="button" aria-label={label} title={label} popoverTarget={id}
      onKeyDown={event => {
        if (event.key !== 'ArrowDown' || !menu.current) return
        event.preventDefault()
        if (!menu.current.matches(':popover-open')) menu.current.showPopover()
        menu.current.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus()
      }}>
      <Ellipsis size={20} aria-hidden="true" />
    </button>
    <div id={id} ref={menu} className="audit-actions-popover" popover="auto" role="group" aria-label={label} onKeyDown={tab}>
      {context && <p className="audit-actions-context">{context}</p>}
      {items.map(({ label, icon: Icon, run, disabled, danger }) =>
        <button key={label} type="button" disabled={disabled} data-danger={danger || undefined} onClick={() => {
          menu.current?.hidePopover()
          trigger.current?.focus({ preventScroll: true })
          run()
        }}><Icon size={16} aria-hidden="true" /><span>{tr(label)}</span></button>)}
    </div>
  </div>
}

export function AuditDialog({ title, children, close, size = 'wide' }: {
  title: string; children: ReactNode; close: () => void; size?: 'compact' | 'wide'
}) {
  const id = useId()
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const dialog = ref.current
    const previous = document.activeElement
    dialog?.showModal()
    return () => {
      if (dialog?.open) dialog.close()
      if (document.activeElement === document.body && previous instanceof HTMLElement && previous.isConnected) {
        previous.focus({ preventScroll: true })
      }
    }
  }, [])

  return <dialog ref={ref} aria-labelledby={id} className="audit-dialog" data-size={size}
    onCancel={event => { event.preventDefault(); close() }}>
    <header className="audit-dialog-header">
      <h2 id={id}>{title}</h2>
      <button type="button" className="audit-icon-button" aria-label={tr('Close')} onClick={close}><X size={20} aria-hidden="true" /></button>
    </header>
    <div className="audit-dialog-body">{children}</div>
  </dialog>
}
