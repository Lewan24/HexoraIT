import { useEffect, useRef, useState, type PointerEvent } from 'react'
import type { DashboardSection } from './dashboardLayout'

export function useDashboardDrag<T extends DashboardSection>(move: (from: T, to: T) => void, order: T[]) {
  const [drag, setDrag] = useState<{ from: T; to?: T }>()
  const cleanup = useRef<(() => void) | null>(null)

  function cancel() {
    cleanup.current?.()
    setDrag(undefined)
  }

  useEffect(() => () => cleanup.current?.(), [])

  const bindings = (id: T, title: string) => ({
    onPointerDownCapture(event: PointerEvent<HTMLButtonElement>) {
      if (!event.isPrimary || event.button !== 0 || cleanup.current) return
      event.preventDefault()
      const { pointerId, clientX: startX, clientY: startY } = event
      const scroller = event.currentTarget.closest('main')
      const grid = event.currentTarget.closest<HTMLElement>('[data-dashboard-grid]')
      if (!grid) return
      const origin = grid.getBoundingClientRect()
      // Use the initial slots, not the animated elements moving under the pointer.
      const slots = Array.from(grid.querySelectorAll<HTMLElement>('[data-dashboard-tile]'), tile => ({
        section: order.find(section => section === tile.dataset.dashboardTile),
        rect: tile.getBoundingClientRect(),
      }))
      const dropTarget = (clientX: number, clientY: number) => {
        const bounds = grid.getBoundingClientRect()
        const px = clientX - bounds.left + origin.left
        const py = clientY - bounds.top + origin.top
        if (px < origin.left - 16 || px > origin.right + 16 || py < origin.top - 16 || py > origin.bottom + 32) return
        let closest: T | undefined
        let distance = Infinity
        for (const { section, rect } of slots) {
          const d = Math.hypot(Math.max(rect.left - px, px - rect.right, 0), Math.max(rect.top - py, py - rect.bottom, 0))
          if (d < distance) { closest = section; distance = d }
        }
        return closest
      }
      const badge = document.createElement('div')
      badge.className = 'pointer-events-none fixed left-0 top-0 z-[1000] max-w-[75vw] truncate rounded-xl bg-blue-600 px-4 py-2 text-sm font-semibold text-white shadow-xl'
      badge.setAttribute('aria-hidden', 'true')
      let destination: T | undefined
      let x = startX
      let y = startY
      let active = false
      let frame = 0
      const updateTarget = () => {
        const to = dropTarget(x, y)
        if (!badge.isConnected || destination !== to) {
          destination = to
          const position = slots.findIndex(slot => slot.section === to) + 1
          badge.textContent = to ? position + ' / ' + slots.length + ' · ' + title : title
          if (!badge.isConnected) document.body.append(badge)
          setDrag({ from: id, to })
        }
        const left = Math.max(8, Math.min(x + 14, window.innerWidth - badge.offsetWidth - 8))
        badge.style.transform = 'translate(' + left + 'px,' + (y < 62 ? y + 18 : y - 54) + 'px)'
        badge.style.opacity = to ? '1' : '0.55'
      }

      const scroll = () => {
        if (active && scroller) {
          const { top, bottom } = scroller.getBoundingClientRect()
          const edge = 56
          const delta = y < top + edge ? -Math.min(16, (top + edge - y) / 4)
            : y > bottom - edge ? Math.min(16, (y - bottom + edge) / 4) : 0
          if (delta) scroller.scrollTop += delta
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
      window.addEventListener('resize', cancel)
      scroller?.addEventListener('scroll', onScroll)
      function onScroll() { if (active) updateTarget() }
      frame = requestAnimationFrame(scroll)
      cleanup.current = () => {
        cancelAnimationFrame(frame)
        window.removeEventListener('pointermove', onMove)
        window.removeEventListener('pointerup', onUp)
        window.removeEventListener('pointercancel', onCancel)
        window.removeEventListener('keydown', onKey)
        window.removeEventListener('blur', cancel)
        window.removeEventListener('resize', cancel)
        scroller?.removeEventListener('scroll', onScroll)
        badge.remove()
        cleanup.current = null
      }
    },
  })

  return { drag, bindings, cancel }
}
