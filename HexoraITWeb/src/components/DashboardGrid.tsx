import { useLayoutEffect, useRef, type ReactNode } from 'react'
import { dashboardPositions } from '../lib/dashboardLayout'

// Keep one keyed DOM tree so moving between columns preserves focus and panel state.
export default function DashboardGrid({ className, children }: { className: string; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const grid = ref.current!
    const tiles = Array.from(grid.children) as HTMLElement[]
    const arrange = () => {
      const style = getComputedStyle(grid)
      // Computed gridTemplateColumns includes implicit tracks left over after resizing.
      const columns = Number(style.getPropertyValue('--tile-columns')) || 1
      const gap = parseFloat(style.columnGap)
      const slots = dashboardPositions(tiles.map(tile => tile.offsetHeight), columns, gap)
      const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches
      const before = tiles.map(tile => tile.getBoundingClientRect())
      const changed = slots.flatMap(({ column, top }, index) => {
        const tile = tiles[index]!
        if (tile.style.gridColumn === String(column + 1) && tile.style.marginTop === top + 'px') return []
        const placed = !!tile.style.gridRow
        tile.style.gridRow = '1 / 2'
        tile.style.gridColumn = String(column + 1)
        tile.style.marginTop = top + 'px'
        return placed ? [{ tile, rect: before[index]! }] : []
      })
      if (!changed.length || reduce) return
      const origin = grid.getBoundingClientRect()
      const deltas = changed.map(({ tile, rect }) => {
        return { tile, x: rect.left - origin.left - tile.offsetLeft, y: rect.top - origin.top - tile.offsetTop }
      })
      for (const { tile, x, y } of deltas) {
        if (Math.abs(x) + Math.abs(y) < 2) continue
        tile.animate([{ transform: 'translate(' + x + 'px,' + y + 'px)' }, { transform: 'none' }],
          { duration: 230, easing: 'cubic-bezier(.2,.8,.2,1)' })
      }
    }
    arrange()
    const observer = new ResizeObserver(arrange)
    tiles.forEach(tile => observer.observe(tile))
    observer.observe(grid)
    return () => observer.disconnect()
  })
  return <div ref={ref} data-dashboard-grid="" className={'relative grid items-start [overflow-anchor:none] [--tile-columns:1] xl:[--tile-columns:2] ' + className}
    style={{ gridTemplateColumns: 'repeat(var(--tile-columns), minmax(0, 1fr))' }}>{children}</div>
}
