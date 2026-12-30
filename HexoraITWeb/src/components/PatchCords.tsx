import { useLayoutEffect, useRef, useState } from 'react'
import type { Cable } from '../lib/useWiring'

type Point = { x: number; y: number; edge: number; offset: number; clipped: boolean }
type Wire = { cable: Cable; a: Point; b: Point; path: string }

// Measure the actual port rows, including horizontal scrolling and variable U heights.
export default function PatchCords({ cables, focus, colors }: { cables: Cable[]; colors: string[]; focus?: string }) {
  const svg = useRef<SVGSVGElement>(null)
  const [lines, setLines] = useState<Wire[]>([])
  useLayoutEffect(() => {
    const layer = svg.current!
    const rack = layer.parentElement!
    let frame = 0
    function measure() {
      const box = layer.getBoundingClientRect()
      const buttons = new Map(Array.from(rack.querySelectorAll<HTMLElement>('[data-port]'), el => [el.dataset.port, el]))
      function point(el: HTMLElement, bottom: boolean): Point {
        const rect = el.getBoundingClientRect()
        const viewport = el.closest('[data-ports]')!.getBoundingClientRect()
        const center = rect.left + rect.width / 2
        const x = Math.max(viewport.left + 4, Math.min(viewport.right - 4, center))
        return { x: x - box.left, offset: rect.width / 2 + (rect.width < 25 ? 1 : 2), edge: (bottom ? viewport.bottom : viewport.top) - box.top, y: (bottom ? rect.bottom - 3 : rect.top + 3) - box.top, clipped: x !== center }
      }
      const guides = new Map(Array.from(rack.querySelectorAll<HTMLElement>('[data-organizer]'), el => [el.dataset.organizer, el.getBoundingClientRect()]))
      const result: Wire[] = []
      for (const cable of cables) {
        const start = buttons.get(cable.from), end = buttons.get(cable.to)
        if (!start || !end) continue
        const left = start.closest('[data-cabinet]')!, right = end.closest('[data-cabinet]')!
        const cross = left !== right
        const startRow = start.closest('article')!.getBoundingClientRect()
        const endRow = end.closest('article')!.getBoundingClientRect()
        const down = startRow.top <= endRow.top
        const parallel = cross && Math.abs(startRow.top - endRow.top) < 70
        const guide = cable.data.organizerId ? guides.get(cable.data.organizerId) : undefined
        const startDown = guide ? guide.top > startRow.top : down
        const endDown = guide ? guide.top > endRow.top : parallel || !down
        const a = point(start, startDown), b = point(end, endDown)
        const lane = (cable.data.sourcePort * 5 + cable.data.color) % 9
        const sign = down ? 1 : -1
        // Leave inner rows through the gap between columns, keeping port numbers clear.
        function exit(p: Point, direction: number) {
          const inner = !p.clipped && Math.abs(p.edge - p.y) > 24
          const x = inner ? p.x + (p.x > box.width - 30 ? -p.offset : p.offset) : p.x
          const y = inner ? p.edge - direction * 6 : p.y
          const turn = p.y + direction * 6
          const end = p.y + direction * 14
          return {
            x, y,
            out: inner ? ' C '+p.x+' '+turn+' '+x+' '+turn+' '+x+' '+end+' V '+y : '',
            back: inner ? ' V '+end+' C '+x+' '+turn+' '+p.x+' '+turn+' '+p.x+' '+p.y : '',
          }
        }
        const u = exit(a, startDown ? 1 : -1), v = exit(b, endDown ? 1 : -1)
        const gap = Math.abs(v.y - u.y)
        const mid = u.y + (v.y - u.y) * (0.25 + lane * 0.0625)
        const bend = Math.abs(u.x - v.x) < 14 ? 8 + lane : 0
        let path = 'M ' + a.x + ' ' + a.y + u.out
        if (guide) {
          const y = guide.top - box.top + guide.height/2 + (lane-4)*1.95
          const lo = guide.left-box.left, hi = guide.right-box.left
          const clamp = (x:number)=>Math.max(lo+10,Math.min(hi-10,x))
          // Approach distant organizers along the cabinet rail instead of crossing intervening port rows.
          function approach(p:typeof u, row:DOMRect, cabinet:Element, below:boolean) {
            const edge = (below ? row.bottom : row.top)-box.top
            const rail = cabinet.getBoundingClientRect()
            if (Math.abs(edge-y)<64 && rail.left < lo+box.left && rail.right > hi+box.left) return [p]
            const x = (lo+box.left < rail.left ? rail.left+4 : rail.right-4)-box.left+(lane-4)*1.1
            return [p,{x:p.x,y:edge},{x,y:edge}]
          }
          const head = approach(u,startRow,left,startDown), tail = approach(v,endRow,right,endDown)
          const entry = head[head.length-1]!, leave = tail[tail.length-1]!
          const points = [...head,{x:entry.x,y},{x:leave.x,y},...tail.reverse()]
          // Aligned jacks still need a visible loop under a retaining clip.
          if (Math.abs(clamp(entry.x)-clamp(leave.x)) < guide.width/6) {
            const turn = clamp(clamp(entry.x)+(entry.x < (hi+lo)/2 ? 1 : -1)*guide.width/4)
            points.splice(head.length+1,0,{x:turn,y},{x:turn,y:y+5},{x:leave.x,y:y+5})
          }
          for (let i=1;i<points.length-1;i++) {
            const prev=points[i-1]!, corner=points[i]!, next=points[i+1]!
            const before=Math.hypot(prev.x-corner.x,prev.y-corner.y)
            const after=Math.hypot(next.x-corner.x,next.y-corner.y)
            const r=Math.min(14,before/2,after/2)
            if (!r) continue
            path+=' L '+(corner.x+(prev.x-corner.x)*r/before)+' '+(corner.y+(prev.y-corner.y)*r/before)
              +' Q '+corner.x+' '+corner.y+' '+(corner.x+(next.x-corner.x)*r/after)+' '+(corner.y+(next.y-corner.y)*r/after)
          }
          path+=' L '+v.x+' '+v.y
        } else if (cross) {
          const startBox = left.getBoundingClientRect()
          const side = (startBox.left < right.getBoundingClientRect().left ? startBox.right + 8 : startBox.left - 8) - box.left + (lane-4)*1.6
          const rowY = (down ? startRow.bottom : startRow.top) - box.top + sign*(lane-4)*1.2
          const endY = (parallel || !down ? endRow.bottom : endRow.top) - box.top + (parallel ? 1 : -sign)*(lane-4)*1.2
          const dx = Math.sign(side-u.x)*Math.min(14,Math.abs(side-u.x)/3,Math.abs(rowY-u.y)/2)
          const ex = Math.sign(v.x-side)*Math.min(14,Math.abs(side-v.x)/3,Math.abs(endY-v.y)/2)
          const radius = Math.min(16,Math.abs(endY-rowY)/2)
          const dy = Math.sign(endY-rowY)*radius
          path += ' Q '+u.x+' '+rowY+' '+(u.x+dx)+' '+rowY
            +' H '+(side-Math.sign(dx)*radius)+' Q '+side+' '+rowY+' '+side+' '+(rowY+dy)
            +' V '+(endY-dy)+' Q '+side+' '+endY+' '+(side+Math.sign(ex)*radius)+' '+endY
            +' H '+(v.x-ex)+' Q '+v.x+' '+endY+' '+v.x+' '+v.y
        } else if (gap > 180) {
          const side = left.getBoundingClientRect().right - box.left - 5 - lane * 1.2
          const dy = sign * (22 + lane * 2)
          path += ' C '+u.x+' '+(u.y+dy)+' '+side+' '+(u.y+dy)+' '+side+' '+(u.y+dy*2)
            +' V '+(v.y-dy*2)+' C '+side+' '+(v.y-dy)+' '+v.x+' '+(v.y-dy)+' '+v.x+' '+v.y
        } else {
          path += ' C '+(u.x+bend)+' '+mid+' '+(v.x+bend)+' '+mid+' '+v.x+' '+v.y
        }
        path += v.back
        result.push({ cable, a, b, path })
      }
      setLines(result)
    }
    function schedule() {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(measure)
    }
    const observer = new ResizeObserver(schedule)
    observer.observe(rack)
    rack.querySelectorAll('article,[data-ports],[data-cabinet]').forEach(node => observer.observe(node))
    rack.addEventListener('scroll', schedule, true)
    measure()
    return () => {
      observer.disconnect()
      rack.removeEventListener('scroll', schedule, true)
      cancelAnimationFrame(frame)
    }
  }, [cables])
  return <svg ref={svg} aria-hidden="true" className="pointer-events-none absolute inset-0 z-10 size-full overflow-hidden">
    {[...lines].sort((a,b) => Number(a.cable.from === focus) - Number(b.cable.from === focus)).map(({ cable, a, b, path }) => {
      const active = focus === cable.from
      const color = colors[cable.data.color]
      return <g key={cable.from} opacity={active ? 1 : focus ? 0.09 : 0.84} strokeLinecap="round" fill="none">
        <path d={path} transform="translate(0 1.5)" stroke="#020617" strokeOpacity=".32" strokeWidth={active ? 8 : 6}/>
        <path d={path} stroke="var(--color-navy-800)" strokeWidth={active ? 7 : 5}/>
        <path d={path} stroke={color} strokeWidth={active ? 4.5 : 3}/>
        <path d={path} transform="translate(0 -0.65)" stroke="white" strokeOpacity=".38" strokeWidth="1"/>
        {[a,b].map((p,i) => <circle key={i} cx={p.x} cy={p.y} r={active ? 5 : 3.5}
          fill={p.clipped ? 'none' : color} stroke={p.clipped ? color : 'white'} strokeWidth="1.5"/>)}
      </g>
    })}
  </svg>
}
