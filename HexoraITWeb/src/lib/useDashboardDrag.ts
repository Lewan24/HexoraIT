import { useEffect, useRef, useState, type PointerEvent } from 'react'
import { dashboardSections, type DashboardSection } from './dashboardLayout'

function dropTarget(x: number, y: number) {
  const id = document.elementFromPoint(x, y)?.closest<HTMLElement>('[data-dashboard-tile]')?.dataset.dashboardTile
  return dashboardSections.find(section => section === id)
}

export function useDashboardDrag(move: (from: DashboardSection, to: DashboardSection) => void) {
  const [drag, setDrag] = useState<{ from: DashboardSection; to?: DashboardSection }>()
  const cleanup = useRef<(() => void) | null>(null)

  function cancel() {
    cleanup.current?.()
    setDrag(undefined)
  }

  useEffect(() => () => cleanup.current?.(), [])

  const bindings = (id: DashboardSection) => ({
    onPointerDownCapture(event: PointerEvent<HTMLButtonElement>) {
      if (!event.isPrimary || event.button !== 0 || cleanup.current) return
      event.preventDefault()
      const { pointerId, clientX: startX, clientY: startY } = event
      const scroller = event.currentTarget.closest('main')
      let x = startX
      let y = startY
      let active = false
      let frame = 0
      const updateTarget = () => {
        const to = dropTarget(x, y)
        setDrag(previous => previous?.from === id && previous.to === to ? previous : { from: id, to })
      }

      const scroll = () => {
        if (active && scroller) {
          const { top, bottom } = scroller.getBoundingClientRect()
          const edge = 56
          const delta = y < top + edge ? -Math.min(16, (top + edge - y) / 4)
            : y > bottom - edge ? Math.min(16, (y - bottom + edge) / 4) : 0
          if (delta) {
            scroller.scrollTop += delta
            updateTarget()
          }
        }
        frame = requestAnimationFrame(scroll)
      }
      const onMove = (pointer: globalThis.PointerEvent) => {
        if (pointer.pointerId !== pointerId) return
        if (pointer.pointerType === 'mouse' && !(pointer.buttons & 1)) {
          cancel()
          return
        }
        x = pointer.clientX
        y = pointer.clientY
        if (!active && Math.hypot(x - startX, y - startY) < 6) return
        active = true
        updateTarget()
      }
      const onUp = (pointer: globalThis.PointerEvent) => {
        if (pointer.pointerId !== pointerId) return
        const to = dropTarget(pointer.clientX, pointer.clientY)
        cancel()
        if (active && to && to !== id) move(id, to)
      }
      const onCancel = (pointer: globalThis.PointerEvent) => { if (pointer.pointerId === pointerId) cancel() }
      const onKey = (key: KeyboardEvent) => { if (key.key === 'Escape') cancel() }

      window.addEventListener('pointermove', onMove)
      window.addEventListener('pointerup', onUp)
      window.addEventListener('pointercancel', onCancel)
      window.addEventListener('keydown', onKey)
      window.addEventListener('blur', cancel)
      frame = requestAnimationFrame(scroll)
      cleanup.current = () => {
        cancelAnimationFrame(frame)
        window.removeEventListener('pointermove', onMove)
        window.removeEventListener('pointerup', onUp)
        window.removeEventListener('pointercancel', onCancel)
        window.removeEventListener('keydown', onKey)
        window.removeEventListener('blur', cancel)
        cleanup.current = null
      }
    },
  })

  return { drag, bindings, cancel }
}
