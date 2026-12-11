import { useCallback, useEffect, useRef, useState, type MouseEvent, type PointerEvent } from 'react'

export type VaultItem = { kind: 'password' | 'folder'; id: string; name: string; parentId: string | null }

export function useVaultDrag(onDrop: (item: VaultItem, folderId: string | null) => void,
  canDrop: (item: VaultItem, folderId: string | null) => boolean, location: string) {
  const [drag, setDrag] = useState<{ item: VaultItem; x: number; y: number; target: string | null | undefined; location: string }>()
  const gesture = useRef<{
    item: VaultItem; pointer: number; x: number; y: number; startX: number; startY: number;
    active: boolean; scroll: HTMLElement | null
  }>(null)
  const blockClick = useRef<string | null>(null)
  const frame = useRef(0)
  const targetAt = (item: VaultItem, x: number, y: number) => {
    const element = document.elementFromPoint(x, y)?.closest<HTMLElement>('[data-vault-drop]')
    if (!element) return undefined
    const folderId = element.dataset.vaultDrop || null
    return canDrop(item, folderId) ? folderId : undefined
  }
  const cancel = useCallback(() => {
    gesture.current = null
    cancelAnimationFrame(frame.current)
    setDrag(undefined)
  }, [])
  useEffect(() => {
    queueMicrotask(cancel)
    const cancelWithEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && gesture.current) cancel()
    }
    window.addEventListener('keydown', cancelWithEscape)
    return () => {
      window.removeEventListener('keydown', cancelWithEscape)
      gesture.current = null
      cancelAnimationFrame(frame.current)
    }
  }, [cancel, location])

  const bindings = (item: VaultItem, handle = false) => ({
    onPointerDown: (event: PointerEvent<HTMLButtonElement>) => {
      if (event.button !== 0 || !event.isPrimary || (!handle && event.pointerType !== 'mouse') || gesture.current) return
      blockClick.current = null
      event.currentTarget.setPointerCapture(event.pointerId)
      gesture.current = {
        item, pointer: event.pointerId, startX: event.clientX, startY: event.clientY,
        x: event.clientX, y: event.clientY, active: false, scroll: event.currentTarget.closest<HTMLElement>('.workspace-main'),
      }
    },
    onPointerMove: (event: PointerEvent<HTMLButtonElement>) => {
      const current = gesture.current
      if (!current || current.pointer !== event.pointerId) return
      current.x = event.clientX
      current.y = event.clientY
      if (current.active || Math.hypot(current.x - current.startX, current.y - current.startY) < 7) return
      current.active = true
      blockClick.current = item.id
      const update = () => {
        if (gesture.current !== current) return
        if (current.scroll) {
          const bounds = current.scroll.getBoundingClientRect()
          const edge = 56
          const up = Math.max(0, bounds.top + edge - current.y)
          const down = Math.max(0, current.y - bounds.bottom + edge)
          if (up || down) current.scroll.scrollTop += Math.max(-18, Math.min(18, (down - up) / 4))
        }
        const target = targetAt(item, current.x, current.y)
        setDrag(previous => previous?.item.id === item.id && previous.location === location &&
          previous.x === current.x && previous.y === current.y && previous.target === target
          ? previous : { item, x: current.x, y: current.y, target, location })
        frame.current = requestAnimationFrame(update)
      }
      update()
    },
    onPointerUp: (event: PointerEvent<HTMLButtonElement>) => {
      const current = gesture.current
      if (!current || current.pointer !== event.pointerId) return
      const target = current.active ? targetAt(current.item, event.clientX, event.clientY) : undefined
      cancel()
      if (target !== undefined) onDrop(current.item, target)
    },
    onPointerCancel: cancel,
    onLostPointerCapture: cancel,
    onClickCapture: (event: MouseEvent<HTMLButtonElement>) => {
      if (event.detail === 0 || blockClick.current !== item.id) return
      blockClick.current = null
      event.preventDefault()
      event.stopPropagation()
    },
  })

  return { drag: drag?.location === location ? drag : undefined, bindings }
}
