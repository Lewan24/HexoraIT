import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import AssetIcon from './AssetIcon'
import { cordColors, portGroup, portKey, useCordColor, useWiring, type Endpoint } from '../lib/useWiring'
import PatchCords from './PatchCords'
import { MoreVertical, Unplug } from 'lucide-react'
import { assetsApi } from '../api/resources'
import type { Asset, DevicePort, RackPanel } from '../api/types'
import type { NavigateWorkspace } from '../App'
import { useApp } from '../context/useApp'
import { tr } from '../i18n'
import { fitsRackPosition } from '../lib/rackPosition'
import { csv, download } from '../lib/stocktake'
import { PortEditor, PortGrid, CordPalette } from './DevicePorts'

const field = 'rounded-lg border border-edge-default bg-navy-700 p-2 text-sm text-ink-primary'
type Item = { id: string; name: string; first: number; height: number; ports: DevicePort[]; asset?: Asset; panel?: RackPanel }

type RackProps = { rack: Asset; navigate: NavigateWorkspace }

type Drag = { source:string; item:Item; destination?:string; unit?:number; valid:boolean }

function useRackDrag(racks: Asset[], wiring: ReturnType<typeof useWiring>, reset:()=>void, preview:React.RefObject<HTMLDivElement | null>) {
  const {canWrite,reloadAssets} = useApp()
  const [drag,setDrag] = useState<Drag>()
  const [saving,setSaving] = useState(false)
  const [error,setError] = useState('')
  const controller = useRef<AbortController | null>(null)
  useEffect(()=>()=>controller.current?.abort(),[])

  async function drop({source,item,destination,unit,valid}:Drag) {
    setError('')
    if (!destination || !unit || (source===destination && unit===item.first)) return
    if (!valid) { setError(tr('Rack units occupied')); return }
    setSaving(true)
    try {
      await assetsApi.moveMount(source,item.id,unit,item.height,destination,!!item.panel)
      reset()
      if (item.panel || source!==destination) await reloadAssets()
    } catch { setError(tr('Rack change failed')) }
    finally { wiring.refresh(); setSaving(false) }
  }

  function begin(e:React.PointerEvent<HTMLElement>,source:string,item:Item) {
    if (!e.isPrimary || e.button!==0 || !(e.target instanceof Element) || e.target.closest('[data-rack-menu]')) return
    const face = e.currentTarget
    const viewport = face.closest<HTMLElement>('[data-rack-scroll]')!
    const main = face.closest<HTMLElement>('.workspace-main')
    if (e.target.matches('[data-ports]') || (e.pointerType!=='mouse' && e.target.closest('[data-ports]'))) return
    controller.current?.abort()
    const control = controller.current = new AbortController()
    const options = {signal:control.signal,capture:true}
    let x=e.clientX, y=e.clientY, frame=0
    const pointer = e.pointerId
    const origin = {x,y}
    let current:Drag | undefined

    function locate() {
      const slot = document.elementsFromPoint(x,y).find(el=>el.hasAttribute('data-rack-unit'))
      const unit = Number(slot?.getAttribute('data-rack-unit'))
      const rack = racks.find(r=>r.id===slot?.getAttribute('data-rack'))
      const destination = rack && canWrite('assets',rack.id) ? rack.id : undefined
      if (current && current.unit===unit && current.destination===destination) return
      const occupied = wiring.graph?.mounts.filter(m=>m.sourceId===destination).map(m=>({id:m.id,first:m.firstUnit!,height:m.height!})) ?? []
      for (const p of rack?.panels ?? []) occupied.push({id:p.id,first:p.firstUnit,height:p.height})
      const valid = !!destination && fitsRackPosition(occupied,destination===source ? item.id : '',unit,item.height,rack?.rackUnits ?? 0)
      current = {source,item,destination,unit,valid}
      setDrag(current)
    }
    function scroll() {
      if (preview.current) {
        const left = Math.min(x+14,window.innerWidth-preview.current.offsetWidth-6)
        preview.current.style.transform='translate('+left+'px,'+Math.max(46,y-6)+'px)'
      }
      const bounds=viewport.getBoundingClientRect()
      const dx=x<bounds.left+36 ? -16 : x>bounds.right-36 ? 16 : 0
      const dy=y<(main?.getBoundingClientRect().top ?? 0)+48 ? -12 : y>window.innerHeight-48 ? 12 : 0
      if (dx) viewport.scrollLeft+=dx
      if (dy) (main ?? window).scrollBy({top:dy,behavior:'instant'})
      if (dx || dy) locate()
      frame=requestAnimationFrame(scroll)
    }
    function cancel() {
      control.abort()
      setDrag(undefined)
    }
    control.signal.onabort=()=>cancelAnimationFrame(frame)
    window.addEventListener('pointermove',ev=>{
      if (ev.pointerId!==pointer) return
      x=ev.clientX; y=ev.clientY
      if (!current) {
        if (Math.hypot(x-origin.x,y-origin.y)<6) return
        face.setPointerCapture(pointer)
        frame=requestAnimationFrame(scroll)
      }
      locate()
    },options)
    window.addEventListener('pointerup',ev=>{
      if (ev.pointerId!==pointer) return
      if (current) {
        x=ev.clientX; y=ev.clientY
        locate()
        void drop(current)
      }
      cancel()
    },options)
    window.addEventListener('pointercancel',cancel,options)
    window.addEventListener('blur',cancel,{signal:control.signal})
    window.addEventListener('keydown',ev=>{if(ev.key==='Escape') cancel()},options)
  }
  return {drag,begin,saving,error}
}

export default function RackLayout({rack,navigate}: RackProps) {
  const {canWrite} = useApp()
  const wiring = useWiring(rack.id)
  const {byId,mounted,links,busy} = wiring
  const viewport = useRef<HTMLDivElement>(null)
  const [color,chooseColor] = useCordColor()
  const [showCords,setShowCords] = useState(false)
  const [start,setStart] = useState<Endpoint>()
  const [pinned,setPinned] = useState('')
  const [hover,setHover] = useState<string>()
  const [hint,setHint] = useState('')
  const racks = useMemo(() => rack.rackSet ? [...byId.values()].filter(a=>a.type==='Rack' && a.rackSet===rack.rackSet)
    .sort((a,b)=>(a.rackPosition ?? 1)-(b.rackPosition ?? 1) || a.name.localeCompare(b.name) || a.id.localeCompare(b.id)) : [rack], [byId,rack])
  const multi = racks.length > 1
  const cables = useMemo(() => {
    const visible = new Set(racks.map(r=>r.id))
    for (const mount of mounted.values()) if (visible.has(mount.sourceId)) visible.add(mount.targetId)
    return wiring.cables.filter(c=>visible.has(c.data.sourceId) || visible.has(c.data.switchId))
  }, [racks,mounted,wiring.cables])
  const organizers = racks.flatMap(r=>r.panels?.filter(p=>p.organizer).map(p=>({
    id:p.id,rack:r.id,label:[multi && r.name,'U'+p.firstUnit,p.name].filter(Boolean).join(' · ')
  })) ?? [])
  const active = cables.find(c=>c.from===pinned)
  const highlighted = (hover && links.get(hover)) || active
  function reset() { setStart(undefined); setPinned(''); setHover(undefined); setHint('') }
  const preview = useRef<HTMLDivElement>(null)
  const movement = useRackDrag(racks,wiring,reset,preview)
  function choose(end: Endpoint) {
    if (busy) return
    const cable = links.get(portKey(end))
    setHint('')
    setPinned(cable && pinned!==cable.from ? cable.from : '')
    if (cable) { setStart(undefined); return }
    if (!start || start.asset.id === end.asset.id) {
      setStart(start && portKey(start)===portKey(end) ? undefined : end)
      return
    }
    if (!canWrite('assets',start.asset.id) || !canWrite('assets',end.asset.id)) {
      const panel = start.panelId ? start : end.panelId ? end : undefined
      const sw = start.asset.type==='Switch' ? start : end
      if (!panel || mounted.get(sw.asset.id)?.sourceId !== panel.asset.id || !canWrite('assets',panel.asset.id)) {
        setHint(tr('Wiring failed'))
        return
      }
    }
    if (start.asset.type !== 'Switch' && end.asset.type !== 'Switch') {
      setHint(tr('Choose switch port'))
      return
    }
    void wiring.connect(start,end,color).then(ok=>{if(ok) reset()})
  }
  return <section className="mx-auto w-full min-w-0 space-y-3" style={{maxWidth:multi ? (racks.length*60-1)+'rem' : '70rem'}}>
    {rack.rackSet && <div data-rack-set className="flex flex-wrap items-center gap-2">
      <h3 className="mr-2 text-sm font-semibold">{tr('Rack set')} · {rack.rackSet}</h3>
      {racks.map((r,n)=><button key={r.id} className="rounded-md border border-edge-default bg-navy-800 px-2 py-1 text-xs text-ink-link"
        onClick={()=>{
          const el = viewport.current?.querySelectorAll<HTMLElement>('[data-cabinet]')[n]
          if (el) viewport.current?.scrollTo({left:el.offsetLeft})
        }}>{n+1} · {r.name}</button>)}
    </div>}
    <div className="space-y-2 rounded-xl border border-edge-default bg-navy-800 p-3 text-xs">
      <div className="flex flex-wrap items-center gap-3">
        <label className="flex cursor-pointer items-center gap-2 font-medium">
          <input type="checkbox" className="size-4 accent-blue-500" checked={showCords}
            onChange={e=>{setShowCords(e.target.checked);reset()}}/>
          {tr('Show patch cords')} · {cables.length}
        </label>
        {showCords && <CordPalette color={color} choose={chooseColor}/>}
        {showCords && cables.length > 0 && <select className={'min-w-0 max-w-full '+field} aria-label={tr('Patch cords')}
          value={active?.from ?? ''} onChange={e=>{reset();setPinned(e.target.value)}}>
          <option value="">{tr('All patch cords')}</option>
          {cables.map(c=><option key={c.from} value={c.from}>{c.label}</option>)}
        </select>}
        {showCords && active && organizers.length>0 && <label className="flex max-w-full items-center gap-2">
          <span className="shrink-0">{tr('Cable route')}</span>
          <select className={'min-w-0 max-w-64 '+field} disabled={busy || !wiring.canDisconnect(active)}
            value={organizers.find(o=>o.id===active.data.organizerId)?.id ?? ''}
            onChange={e=>{
              const next=organizers.find(o=>o.id===e.target.value)
              void wiring.routeCable(active,next?.rack,next?.id)
            }}>
            <option value="">{tr('Direct')}</option>
            {organizers.map(o=><option key={o.id} value={o.id} disabled={!canWrite('assets',o.rack)}>{o.label}</option>)}
          </select>
        </label>}
        {showCords && active && wiring.canDisconnect(active) && <button className="flex items-center gap-1 text-red-500" disabled={busy}
          onClick={()=>void wiring.disconnect(active).then(ok=>{if(ok) reset()})}>
          <Unplug size={15}/>{tr('Disconnect cable')}</button>}
      </div>
      {showCords && <div role="status" className="flex flex-wrap items-center gap-2 text-ink-secondary wrap-anywhere">
        {start ? <><strong>{start.asset.name} {start.asset.panels?.find(p=>p.id===start.panelId)?.name} · {start.port}</strong>
          {hint || tr(start.asset.type==='Switch' ? 'Choose peer port' : 'Choose switch port')}
          <button className="text-ink-link" onClick={reset}>{tr('Cancel')}</button></>
          : highlighted?.label ?? tr(canWrite('assets',rack.id) ? 'Connect ports hint' : 'Trace ports hint')}
      </div>}
      {showCords && !active && !start && organizers.length>0 && <p className="text-ink-secondary">{tr('Route hint')}</p>}
      {wiring.error && <p role="alert" className="text-red-500">{wiring.error} <button onClick={wiring.refresh}>{tr('Retry')}</button></p>}
    </div>
    {movement.drag && createPortal(<div ref={preview} aria-hidden
      className="pointer-events-none fixed top-0 left-0 z-[1001] max-w-[70vw] -translate-y-full truncate rounded-lg bg-blue-600 px-3 py-2 text-sm font-semibold text-white shadow-xl">
      {movement.drag.item.name} · {movement.drag.item.height}U
      {movement.drag.destination && ' → U'+movement.drag.unit}
    </div>,document.body)}
    {movement.error && <p role="alert" className="text-sm text-red-500">{movement.error}</p>}
    <div data-rack-scroll ref={viewport} className="max-w-full overflow-x-auto pb-2">
      <div className={'relative flex items-start gap-4 '+(multi ? 'w-max min-w-full' : 'w-full')}>
        {racks.map(r=><RackColumn movement={movement} key={r.id} rack={r} navigate={navigate} wiring={wiring} multi={multi}
          showCords={showCords} start={start} choose={choose} highlight={setHover} reset={reset}/>)}
        {showCords && cables.length > 0 && <PatchCords colors={cordColors} cables={cables} focus={highlighted?.from}/>}
      </div>
    </div>
  </section>
}

function RackColumn({movement,rack,navigate,wiring,multi,showCords,start,choose,highlight,reset}: RackProps & {
  movement:ReturnType<typeof useRackDrag>; wiring: ReturnType<typeof useWiring>; multi:boolean; showCords:boolean; start?:Endpoint
  choose:(end:Endpoint)=>void; highlight:(key?:string)=>void; reset:()=>void
}) {
  const { assets, canRead, canWrite, reloadAssets } = useApp()
  const { links, cables } = wiring
  const mounts = wiring.graph?.mounts.filter(m=>m.sourceId===rack.id)
  const group = (i: Item) => portGroup(i.asset?.id ?? rack.id,i.panel?.id)
  const network = (i: Item) => !!i.panel || i.asset?.type === 'Switch'
  const [error,setError] = useState('')
  const [device, setDevice] = useState('')
  const [first, setFirst] = useState(1)
  const [height, setHeight] = useState(1)
  const [moving, setMoving] = useState('')
  const [menu, setMenu] = useState<string>()
  const [menuPoint, setMenuPoint] = useState({ x: 0, y: 0 })
  const {drag} = movement
  const over = drag?.destination===rack.id ? drag.unit : undefined
  const dragged = drag?.item
  function openMenu(id: string, x: number, y: number) {
    setMenuPoint({ x: Math.max(4, Math.min(x, window.innerWidth - 228)), y: Math.max(4, Math.min(y, window.innerHeight - 242)) })
    setMenu(id)
  }
  const [editor, setEditor] = useState<{ device: Asset; panel?: RackPanel; editPanel?: boolean; organizer?:boolean }>()
  const [saving,setBusy] = useState(false)
  const busy = saving || wiring.busy || movement.saving
  const firstRef = useRef<HTMLInputElement>(null)
  const units = rack.rackUnits ?? 0
  useEffect(() => {
    if (!menu) return
    const outside = (e: PointerEvent) => { if (!(e.target instanceof Element && e.target.closest('[data-rack-menu]')?.getAttribute('data-rack-menu')===rack.id)) setMenu(undefined) }
    const escape = (e: KeyboardEvent) => { if (e.key === 'Escape') setMenu(undefined) }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('keydown', escape)
    return () => { document.removeEventListener('pointerdown', outside); document.removeEventListener('keydown', escape) }
  }, [menu,rack.id])

  const devices = assets.filter(a => a.id !== rack.id && !['Rack','VirtualMachine'].includes(a.type) && canRead('assets',a.id))
  const items: Item[] = (mounts ?? []).flatMap(m => {
    const asset = devices.find(a => a.id === m.targetId)
    return asset ? [{ id:m.id, name:asset.name, first:m.firstUnit!, height:m.height!, ports:asset.ports ?? [], asset }] : []
  })
  for (const p of rack.panels ?? []) items.push({ id:p.id, name:p.name, first:p.firstUnit, height:p.height, ports:p.ports, panel:p })
  items.sort((a,b) => b.first-a.first)
  const slots = Array.from({length:units}, (_,i) => units-i)
  const fits = Number.isInteger(first) && Number.isInteger(height) && first >= 1 && height >= 1 && first + height - 1 <= units
  const conflict = items.some(i => i.id !== moving && first < i.first+i.height && i.first < first+height)
  const free = [...slots].reverse().find(u => !items.some(i => i.first <= u && u < i.first+i.height)) ?? 1
  const writable = canWrite('assets',rack.id)
  async function act(operation: () => Promise<void>) {
    if (busy) return
    setBusy(true); setMenu(undefined); setError('')
    try { await operation(); reset(); setMoving(''); setDevice('') }
    catch { setError(tr('Rack change failed')) }
    finally { wiring.refresh(); setBusy(false) }
  }
  function disconnectAll(item: Item) {
    const cableCount = wiring.wired(item.asset?.id ?? rack.id,item.panel?.id).length
    const manual = item.ports.filter((p,n) => p.connected && !links.has(group(item)+':'+n)).length
    setMenu(undefined)
    if (!window.confirm(item.name + '\n' + tr('Disconnect all ports?') + '\n' +
      tr('Patch cords') + ' · ' + cableCount + '\n' + tr('Manually connected ports') + ' · ' + manual)) return
    void act(async () => {
      await assetsApi.disconnectPorts(rack.id, {
        panelId: item.panel?.id, mountId: item.panel ? undefined : item.id, cableCount,
        rackVersion: rack.hardwareVersion ?? 0, switchVersion: item.asset?.hardwareVersion ?? 0,
      })
      reset()
      await reloadAssets()
    })
  }
  function remove(i: Item) {
    if (i.panel && wiring.wired(rack.id,i.id).length) { setMenu(undefined); setError(tr('Disconnect cables first')); return }
    const message = i.panel?.organizer ? tr('Remove organizer warning') : i.panel ? tr('Remove panel warning') : tr('Unmount confirmation') + (cables.some(c => c.mount === i.id) ? '\n' + tr('Unmount removes cables') : '')
    if (!window.confirm(i.name + '\n' + message)) return
    void act(async () => {
      if (i.panel) {
        await assetsApi.hardware(rack.id, { version:rack.hardwareVersion ?? 0, managedSwitch:false, ports:[],
          panels:(rack.panels ?? []).filter(p => p.id !== i.id), confirmLoss:true })
        await reloadAssets()
      } else {
        await assetsApi.removeRelation(rack.id,i.id)
        if (cables.some(c => c.mount === i.id)) await reloadAssets()
      }
    })
  }
  function edit(i: Item) {
    setMenu(undefined)
    if (i.panel) setEditor({device:rack,panel:i.panel,editPanel:true})
    else if (i.asset) setEditor({device:i.asset})
  }

  const available = slots.filter(u => !items.some(i => i.first <= u && u < i.first+i.height)).length
  return <section data-cabinet={rack.id} className={'flex min-w-0 flex-col gap-3 '+(multi?'w-[49rem] shrink-0 grow':'w-full')}>
    {multi && <div className="flex items-center justify-between rounded-lg border border-edge-default bg-navy-800 px-3 py-2">
      <button className="truncate font-semibold text-ink-link" onClick={()=>navigate('asset-detail',rack.id)}>{rack.name}</button>
      <span className="font-mono text-xs text-ink-muted">#{rack.rackPosition ?? 1}</span>
    </div>}
    <div className="flex flex-wrap items-center justify-between gap-2"><strong className="max-w-[35%] truncate">{[rack.location,units+' U'].filter(Boolean).join(' · ')}</strong>
      <div className="flex flex-1 items-center gap-3 text-xs text-ink-secondary">
        <div className="h-1.5 w-32 max-w-[25vw] overflow-hidden rounded-full bg-navy-700">
          <div className="h-full bg-blue-500" style={{width: units ? (units-available)*100/units+'%' : 0}}/>
        </div>
        {mounts && <span>{tr('Free units')} · {available}/{units}</span>}
      </div>
      <span className="flex items-center gap-1 text-[11px] text-ink-secondary"><span className="size-2 rounded-sm bg-amber-500"/>{tr('Port note')}</span>
      <button className={field} disabled={!mounts} onClick={() => {
        const rows = items.flatMap(i => (i.ports.length ? i.ports : [null]).map((p,n) =>
          [i.name,String(i.first),String(i.height),p ? String(n+1) : '',p ? tr(p.connected || links.has(group(i)+':'+n) ? 'Connected port':'Free port') : '',p?.description ?? '']))
        download(new Blob([csv([['Name','First unit','Height (U)','Port','Status','Port description'].map(k => tr(k)),...rows])],{type:'text/csv;charset=utf-8'}),rack.name+'.csv')
      }}>CSV</button></div>
    {error && <p role="alert">{error} <button className={field} onClick={() => {setError('');wiring.refresh()}}>{tr('Retry')}</button></p>}
    {writable && <div className={'flex flex-wrap items-end gap-3 rounded-xl border border-edge-default bg-navy-800 p-3 text-xs leading-6 text-ink-secondary '+(multi?'order-last':'')}>
      {moving ? <strong>{items.find(i=>i.id===moving)?.name}</strong> : <label className="min-w-0 flex-auto">{tr('Mounted device')}<select className={'block w-full max-w-full '+field} value={device} onChange={e=>setDevice(e.target.value)}>
        <option value="">—</option>{devices.filter(a=>a.type!=='PatchPanel' && !wiring.mounted.has(a.id)).map(a=><option key={a.id} value={a.id}>{a.name}</option>)}</select></label>}
      <label>{tr('First unit')}<input ref={firstRef} type="number" min="1" max={units} className={'block w-20 '+field} value={first || ''} onChange={e=>setFirst(Number(e.target.value))}/></label>
      <label>{tr('Height (U)')}<input type="number" min="1" max={units} className={'block w-20 '+field} value={height || ''} onChange={e=>setHeight(Number(e.target.value))}/></label>
      <button className={field+' border-blue-500/50 bg-blue-500/15 text-ink-link disabled:opacity-50'} disabled={!mounts || (!moving && !device) || !fits || conflict || busy}
        onClick={()=>act(async()=>{if(moving) await assetsApi.moveMount(rack.id,moving,first,height)
          else await assetsApi.addRelation(rack.id,device,'rackMount',{firstUnit:first,height})})}>{tr(moving?'Save':'Mount device')}</button>
      {moving ? <button className={field} onClick={()=>setMoving('')}>{tr('Cancel')}</button>
        : <><button className={field} disabled={!mounts || busy} onClick={()=>setEditor({device:rack,editPanel:true})}>{tr('Add patch panel')}</button>
          <button className={field} disabled={!mounts || busy} onClick={()=>setEditor({device:rack,editPanel:true,organizer:true})}>{tr('Add organizer')}</button></>}
      {conflict && (moving || device) && <p role="status" className="text-sm text-amber-400">{tr('Rack units occupied')}</p>}
    </div>}
    {mounts && <div className={'relative grid min-w-0 grid-cols-[2.75rem_minmax(0,1fr)] rounded-xl border border-edge-strong bg-navy-900 p-1 shadow-inner '+(multi?'auto-rows-[minmax(2.25rem,auto)]':'sm:p-2 auto-rows-[minmax(2.75rem,auto)]')}
>
      {slots.map(u => {
        const target = dragged && over && u >= over && u < over + dragged.height
        const occupied = items.some(i => i.first <= u && u < i.first+i.height)
        return <div key={u} data-rack={rack.id} data-rack-unit={u} style={{gridRow:units-u+1,gridColumn:'1 / -1'}}
          className={'flex items-center border-b border-edge-default/60 ' + (target && over ?
            'z-30 ring-1 ring-inset ' + (drag?.valid
              ? 'bg-blue-500/20 ring-blue-400' : 'bg-red-500/20 ring-red-400') : '')}>
          <span className={'grid h-full w-10 place-items-center border-x border-edge-default bg-navy-800 font-mono text-xs ' +
            (occupied ? 'text-ink-primary' : 'text-ink-muted')}>U{u}</span>
          {!occupied && <span className="mx-3 flex-1 border-t border-dashed border-edge-default"/>}
        </div>
      })}
      {items.map(i => <article key={i.id} style={{gridRow:(units-i.first-i.height+2)+' / span '+i.height,gridColumn:2}}
            className={'relative my-0.5 flex min-w-0 items-center select-none gap-1 rounded-lg border border-l-[3px] border-edge-strong bg-navy-800 p-1.5 shadow-sm sm:gap-2 ' +
              (i.panel?.organizer ? 'border-l-slate-400' : i.panel ? 'border-l-violet-400' : i.asset?.type === 'Switch' ? 'border-l-teal-400' : 'border-l-blue-400') +
              (drag?.source===rack.id && dragged?.id===i.id ? ' opacity-50' : '') +
              (writable && !busy ? ' cursor-grab active:cursor-grabbing' : '')}
            tabIndex={0} onPointerDown={e=>{if(writable && !busy) movement.begin(e,rack.id,i)}}
            onKeyDown={e => { if (e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10')) {
              e.preventDefault(); const rect=e.currentTarget.getBoundingClientRect(); openMenu(i.id,rect.left+20,rect.top+16)
            } }}
            onContextMenu={e=>{e.preventDefault();e.stopPropagation();openMenu(i.id,e.clientX,e.clientY)}}>
            {i.panel?.organizer ? <>
              <div data-organizer={i.id} className="relative flex h-7 min-w-0 flex-1 touch-none items-center justify-around rounded border border-slate-600 bg-linear-to-b from-slate-700 via-slate-900 to-slate-800 shadow-inner">
                {[0,1,2,3,4,5].map(n=><span key={n} className="relative z-20 h-8 w-2 sm:w-2.5 rounded-xs border border-slate-950 bg-linear-to-r from-slate-600 via-slate-700 to-slate-900 shadow-md ring-1 ring-white/15"/>)}
              </div>
              <div className="relative z-20 flex w-[35%] max-w-36 touch-none items-center gap-2 rounded bg-navy-800 px-1 text-xs">
                <strong className="min-w-0 truncate" title={i.name}>{i.name}</strong>
                <span className="shrink-0 rounded bg-navy-700 px-1.5 py-0.5 font-mono text-ink-secondary" title={tr('Patch cords')}>{cables.filter(c=>c.data.organizerId===i.id).length}</span>
              </div>
            </> : <div className={'relative z-20 flex min-w-0 items-center gap-1 rounded bg-navy-800 ' +
              (network(i) && i.ports.length ? 'order-1 min-w-[35%] flex-1 pl-1 sm:min-w-36' : 'flex-1') +
              (writable ? ' touch-none' : '')}>
              <div className="flex min-w-0 flex-1 items-center gap-1">
                <span className={'mx-1 hidden rounded-md bg-navy-700 p-2 text-ink-secondary '+(network(i)?'':'sm:block')}><AssetIcon type={i.panel ? 'PatchPanel' : i.asset!.type} size={18}/></span>
                <div className="min-w-0 flex-1">
                  <strong className="block text-sm wrap-anywhere">{i.name}</strong>
                  <div className="mt-0.5 flex flex-wrap gap-x-3 text-xs text-ink-secondary">
                    <span>{tr(i.panel?'PatchPanel':i.asset?.type==='Switch'?(i.asset.managedSwitch?'Managed switch':'Unmanaged switch'):i.asset!.type)}</span>
                    {i.asset?.ip && <span className="font-mono wrap-anywhere">{i.asset.ip}</span>}
                    {i.ports.length > 0 && <span className="inline-flex items-center gap-1" title={tr('Connected port')}><span className="size-1.5 rounded-full bg-emerald-400"/>{i.ports.filter((p,n) => p.connected || links.has(group(i)+':'+n)).length}/{i.ports.length}</span>}
                  </div>
                </div>
              </div>
            </div>}
            <div className="relative z-20 order-last flex shrink-0 items-center gap-1 rounded-md bg-navy-800">
              <span className={'ml-auto hidden shrink-0 rounded border border-edge-default px-1 py-1 font-mono text-xs text-ink-muted '+(network(i) && multi ? '' : 'sm:inline-block')}>{i.height}U</span>
              <div data-rack-menu={rack.id}>{(!i.panel || writable) && <button className="rounded-md border border-edge-default bg-navy-700 p-1.5 text-ink-primary hover:border-blue-400" aria-label={tr('Device menu')+' · '+i.name} aria-haspopup="menu" aria-expanded={menu===i.id}
                onClick={e=>{const rect=e.currentTarget.getBoundingClientRect(); openMenu(i.id,rect.right-224,rect.bottom+4)}}><MoreVertical size={16}/></button>}
                {menu===i.id && createPortal(<div data-rack-menu={rack.id} role="menu" aria-label={tr('Device menu')} style={{left:menuPoint.x,top:menuPoint.y}} className="fixed z-[1000] grid gap-1 max-h-[calc(100dvh-8px)] w-56 overflow-y-auto rounded-lg border border-edge-strong bg-navy-800 p-1 shadow-xl">
                  {i.asset && <button className={field} role="menuitem" onClick={()=>navigate('asset-detail',i.asset!.id)}>{tr('Open details')}</button>}
                  {(i.panel ? writable : i.asset && canWrite('assets',i.asset.id)) && <button className={field} role="menuitem" disabled={busy} onClick={()=>edit(i)}>{tr(i.panel?.organizer?'Edit organizer':'Edit ports')}</button>}
                  {writable && !i.panel && <button className={field} role="menuitem" onClick={()=>{setMoving(i.id);setFirst(i.first);setHeight(i.height);setMenu(undefined);firstRef.current?.focus()}}>{tr('Move mount')}</button>}
                  {writable && !i.panel?.organizer && (i.panel || (i.asset && canWrite('assets',i.asset.id))) &&
                    <button className={field+' flex items-center justify-center gap-2 disabled:opacity-50'} role="menuitem"
                      disabled={busy || !i.ports.some((p,n) => p.connected || links.has(group(i)+':'+n))}
                      onClick={()=>disconnectAll(i)}><Unplug size={15}/>{tr('Disconnect all ports')}</button>}
                  {writable && <button className={field+' text-red-400'} role="menuitem" onClick={()=>remove(i)}>{tr(i.panel?.organizer?'Remove organizer':i.panel?'Remove panel':'Unmount device')}</button>}
                </div>,document.body)}
              </div></div>
            {!!i.ports.length && <div className={'min-w-0 '+(network(i) ? 'w-max' : 'flex flex-1 justify-center [&>div]:w-max [&>div]:max-w-full')}>
              <PortGrid compact={multi && (network(i) || i.ports.length>8)} portKey={group(i)} links={links}
                onHighlight={showCords ? key=>highlight(key && links.has(key) ? key : undefined) : undefined}
                select={showCords ? n=>choose({asset:i.asset ?? rack,panelId:i.panel?.id,port:n+1}) : undefined}
                selected={showCords && start && portGroup(start.asset.id,start.panelId)===group(i) ? start.port-1 : undefined}
                ports={i.ports} portsPerSection={(i.panel ?? i.asset)?.portsPerSection} portsPerRow={(i.panel ?? i.asset)?.portsPerRow}/>
            </div>}
          </article>)}
    </div>}
    {editor && <PortEditor {...editor} wired={wiring.wired(editor.device.id,editor.panel?.id)}
      firstUnit={free} occupied={items.filter(i => i.id !== editor.panel?.id)} close={()=>{setEditor(undefined);wiring.refresh()}} />}
  </section>
}
