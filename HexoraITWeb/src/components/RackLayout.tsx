import { useEffect, useRef, useState } from 'react'
import { GripVertical, MoreVertical } from 'lucide-react'
import { assetsApi } from '../api/resources'
import type { Asset, AssetRelation, DevicePort, RackPanel } from '../api/types'
import type { NavigateWorkspace } from '../App'
import { useApp } from '../context/useApp'
import { tr } from '../i18n'
import { fitsRackPosition } from '../lib/rackPosition'
import { csv, download } from '../lib/stocktake'
import { PortEditor, PortGrid } from './DevicePorts'

const field = 'rounded-lg border border-edge-default bg-navy-700 p-2 text-sm text-ink-primary'
type Item = { id: string; name: string; first: number; height: number; ports: DevicePort[]; asset?: Asset; panel?: RackPanel }

export default function RackLayout({ rack, navigate }: { rack: Asset; navigate: NavigateWorkspace }) {
  const { assets, canRead, canWrite, reloadAssets } = useApp()
  const [mounts, setMounts] = useState<AssetRelation[]>()
  const [error, setError] = useState('')
  const [revision, setRevision] = useState(0)
  const [device, setDevice] = useState('')
  const [first, setFirst] = useState(1)
  const [height, setHeight] = useState(1)
  const [moving, setMoving] = useState('')
  const [menu, setMenu] = useState<string>()
  const [menuPoint, setMenuPoint] = useState({ x: 0, y: 0 })
  const [dragging, setDragging] = useState<string>()
  const [over, setOver] = useState<number>()
  function openMenu(id: string, x: number, y: number) {
    setMenuPoint({ x: Math.max(4, Math.min(x, window.innerWidth - 196)), y: Math.max(4, Math.min(y, window.innerHeight - 190)) })
    setMenu(id)
  }
  function endDrag() { setDragging(undefined); setOver(undefined) }
  function unitAt(x: number, y: number) {
    return Number(document.elementFromPoint(x,y)?.closest('[data-rack-unit]')?.getAttribute('data-rack-unit')) || undefined
  }
  const [editor, setEditor] = useState<{ device: Asset; panel?: RackPanel; editPanel?: boolean }>()
  const [busy, setBusy] = useState(false)
  const firstRef = useRef<HTMLInputElement>(null)
  const units = rack.rackUnits ?? 0
  useEffect(() => {
    let active = true
    assetsApi.relations(rack.id).then(rows => {
      if (active) setMounts(rows.filter(r => r.kind === 'rackMount' && r.sourceId === rack.id))
    }).catch(() => { if (active) setError(tr('Failed to load relations.')) })
    return () => { active = false }
  }, [rack.id, revision])
  useEffect(() => {
    if (!menu) return
    const outside = (e: PointerEvent) => { if (!(e.target instanceof Element && e.target.closest('[data-rack-menu]'))) setMenu(undefined) }
    const escape = (e: KeyboardEvent) => { if (e.key === 'Escape') setMenu(undefined) }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('keydown', escape)
    return () => { document.removeEventListener('pointerdown', outside); document.removeEventListener('keydown', escape) }
  }, [menu])

  const devices = assets.filter(a => a.id !== rack.id && !['Rack','VirtualMachine'].includes(a.type) && canRead('assets',a.id))
  const items: Item[] = (mounts ?? []).flatMap(m => {
    const asset = devices.find(a => a.id === m.targetId)
    return asset ? [{ id:m.id, name:asset.name, first:m.firstUnit!, height:m.height!, ports:asset.ports ?? [], asset }] : []
  })
  for (const p of rack.panels ?? []) items.push({ id:p.id, name:p.name, first:p.firstUnit, height:p.height, ports:p.ports, panel:p })
  const slots = Array.from({length:units}, (_,i) => units-i)
  const fits = Number.isInteger(first) && Number.isInteger(height) && first >= 1 && height >= 1 && first + height - 1 <= units
  const conflict = items.some(i => i.id !== moving && first < i.first+i.height && i.first < first+height)
  const free = [...slots].reverse().find(u => !items.some(i => i.first <= u && u < i.first+i.height)) ?? 1
  const writable = canWrite('assets',rack.id)
  async function act(operation: () => Promise<void>) {
    if (busy) return
    setBusy(true); setMenu(undefined); setError('')
    try { await operation(); setMoving(''); setDevice('') }
    catch { setError(tr('Rack change failed')) }
    finally { setRevision(n => n+1); setBusy(false) }
  }
  function drop(id: string | undefined, unit: number | undefined) {
    endDrag()
    const item = items.find(i => i.id === id)
    if (!writable || busy || !unit || !item || unit === item.first) return
    if (!fitsRackPosition(items,item.id,unit,item.height,units)) { setError(tr('Rack units occupied')); return }
    void act(async () => {
      if (item.panel) {
        await assetsApi.hardware(rack.id, { version: rack.hardwareVersion ?? 0, managedSwitch:false, ports:[],
          panels:(rack.panels ?? []).map(p => p.id === item.id ? {...p, firstUnit:unit} : p), confirmLoss:false })
        await reloadAssets()
      } else await assetsApi.moveMount(rack.id,item.id,unit,item.height)
    })
  }
  function remove(i: Item) {
    const message = i.panel ? tr('Remove panel warning') : tr('Unmount confirmation')
    if (!window.confirm(i.name + '\n' + message)) return
    void act(async () => {
      if (i.panel) {
        await assetsApi.hardware(rack.id, { version:rack.hardwareVersion ?? 0, managedSwitch:false, ports:[],
          panels:(rack.panels ?? []).filter(p => p.id !== i.id), confirmLoss:true })
        await reloadAssets()
      } else await assetsApi.removeRelation(rack.id,i.id)
    })
  }
  function edit(i: Item) {
    setMenu(undefined)
    if (i.panel) setEditor({device:rack,panel:i.panel,editPanel:true})
    else if (i.asset) setEditor({device:i.asset})
  }
  return <section className="space-y-4">
    <div className="flex flex-wrap items-center justify-between gap-2"><strong>{[rack.location,units+' U'].filter(Boolean).join(' · ')}</strong>
      <button className={field} disabled={!mounts} onClick={() => {
        const rows = [...items].sort((a,b) => b.first-a.first).flatMap(i => (i.ports.length ? i.ports : [null]).map((p,n) =>
          [i.name,String(i.first),String(i.height),p ? String(n+1) : '',p ? tr(p.connected ? 'Connected port':'Free port') : '',p?.description ?? '']))
        download(new Blob([csv([['Name','First unit','Height (U)','Port','Status','Port description'].map(k => tr(k)),...rows])],{type:'text/csv;charset=utf-8'}),rack.name+'.csv')
      }}>CSV</button></div>
    {error && <p role="alert">{error} <button className={field} onClick={() => {setError('');setRevision(n=>n+1)}}>{tr('Retry')}</button></p>}
    {writable && <div className="flex flex-wrap items-end gap-3">
      {moving ? <strong>{items.find(i=>i.id===moving)?.name}</strong> : <label>{tr('Mounted device')}<select className={'block max-w-full '+field} value={device} onChange={e=>setDevice(e.target.value)}>
        <option value="">—</option>{devices.filter(a=>a.type!=='PatchPanel' && !items.some(i=>i.asset?.id===a.id)).map(a=><option key={a.id} value={a.id}>{a.name}</option>)}</select></label>}
      <label>{tr('First unit')}<input ref={firstRef} type="number" min="1" max={units} className={'block w-20 '+field} value={first || ''} onChange={e=>setFirst(Number(e.target.value))}/></label>
      <label>{tr('Height (U)')}<input type="number" min="1" max={units} className={'block w-20 '+field} value={height || ''} onChange={e=>setHeight(Number(e.target.value))}/></label>
      <button className={field+' disabled:opacity-50'} disabled={!mounts || (!moving && !device) || !fits || conflict || busy}
        onClick={()=>act(async()=>{if(moving) await assetsApi.moveMount(rack.id,moving,first,height)
          else await assetsApi.addRelation(rack.id,device,'rackMount',{firstUnit:first,height})})}>{tr(moving?'Save':'Mount device')}</button>
      {moving ? <button className={field} onClick={()=>setMoving('')}>{tr('Cancel')}</button>
        : <button className={field} disabled={!mounts || busy} onClick={()=>setEditor({device:rack,editPanel:true})}>{tr('Add patch panel')}</button>}
      {conflict && (moving || device) && <p role="status" className="text-sm text-amber-400">{tr('Rack units occupied')}</p>}
    </div>}
    <div className="divide-y divide-edge-default rounded-lg border border-edge-default">{mounts && slots.map(u=>{
      const occupied = items.filter(i=>i.first <= u && u < i.first+i.height)
      const dragged = items.find(i => i.id === dragging)
      const target = dragged && over === u
      return <div key={u} data-rack-unit={u} onDragOver={e => {
        if (dragged) { e.preventDefault(); setOver(u); e.dataTransfer.dropEffect = fitsRackPosition(items,dragged.id,u,dragged.height,units) ? 'move' : 'none' }
      }} onDrop={e => { if (dragged) { e.preventDefault(); drop(dragged.id,u) } }}
        className={'grid grid-cols-[3rem_minmax(0,1fr)] ' + (target ? (fitsRackPosition(items,dragged.id,u,dragged.height,units) ? 'ring-2 ring-inset ring-blue-400' : 'ring-2 ring-inset ring-red-400') : '')}>
        <div className="bg-navy-800 p-2 text-center font-mono text-xs text-ink-muted">U{u}</div>
        <div className="min-w-0">{occupied.length ? occupied.map(i=>u !== i.first+i.height-1
          ? <div key={i.id} className="border-l-2 border-blue-500/60 bg-blue-500/5 px-3 py-1 text-xs text-ink-muted">{i.name}</div>
          : <article key={i.id} className="relative space-y-2 border-l-2 border-blue-500 bg-navy-700/60 p-2"
            tabIndex={0} draggable={writable && !busy} onDragStart={e => {
              if (!writable || busy) { e.preventDefault(); return }
              setMenu(undefined); setDragging(i.id); e.dataTransfer.effectAllowed='move'; e.dataTransfer.setData('text/plain',i.id)
            }} onDragEnd={endDrag}
            onKeyDown={e => { if (e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10')) {
              e.preventDefault(); const rect=e.currentTarget.getBoundingClientRect(); openMenu(i.id,rect.left+20,rect.top+16)
            } }}
            onContextMenu={e=>{e.preventDefault();e.stopPropagation();openMenu(i.id,e.clientX,e.clientY)}}>
            <div className="flex items-center justify-between gap-2">
              <div className="flex min-w-0 flex-wrap items-center gap-1">
                {writable && <span aria-hidden="true" className="touch-none cursor-grab text-ink-muted" onPointerDown={e => {
                  if (e.pointerType === 'mouse' || busy) return
                  e.preventDefault(); e.currentTarget.setPointerCapture(e.pointerId); setDragging(i.id)
                }} onPointerMove={e => { if (e.currentTarget.hasPointerCapture(e.pointerId)) setOver(unitAt(e.clientX,e.clientY)) }}
                  onPointerUp={e => { if (e.currentTarget.hasPointerCapture(e.pointerId)) drop(i.id,unitAt(e.clientX,e.clientY)) }}
                  onPointerCancel={endDrag}><GripVertical size={18}/></span>}
                <strong className="wrap-anywhere">{i.name}</strong> <span className="text-xs text-ink-muted">{tr(i.panel?'PatchPanel':i.asset?.type==='Switch'?(i.asset.managedSwitch?'Managed switch':'Unmanaged switch'):i.asset!.type)}</span></div>
              <div data-rack-menu><button className={field + ' [@media(pointer:fine)]:hidden'} aria-label={tr('Device menu')+' · '+i.name} aria-haspopup="menu" aria-expanded={menu===i.id}
                onClick={e=>{const rect=e.currentTarget.getBoundingClientRect(); openMenu(i.id,rect.right,rect.bottom)}}><MoreVertical size={16}/></button>
                {menu===i.id && <div role="menu" aria-label={tr('Device menu')} style={{left:menuPoint.x,top:menuPoint.y}} className="fixed z-50 grid w-48 rounded-lg border border-edge-strong bg-navy-800 p-1 shadow-xl">
                  {i.asset && <button className={field} role="menuitem" onClick={()=>navigate('asset-detail',i.asset!.id)}>{tr('Open details')}</button>}
                  {(i.panel ? writable : i.asset?.type==='Switch' && canWrite('assets',i.asset.id)) && <button className={field} role="menuitem" onClick={()=>edit(i)}>{tr('Edit ports')}</button>}
                  {writable && !i.panel && <button className={field} role="menuitem" onClick={()=>{setMoving(i.id);setFirst(i.first);setHeight(i.height);setMenu(undefined);firstRef.current?.focus()}}>{tr('Move mount')}</button>}
                  {writable && <button className={field+' text-red-400'} role="menuitem" onClick={()=>remove(i)}>{tr(i.panel?'Remove panel':'Unmount device')}</button>}
                </div>}
              </div></div>
            <PortGrid ports={i.ports} />
          </article>) : <div className="px-3 py-1 text-ink-muted">—</div>}</div></div>
    })}</div>
    {editor && <PortEditor {...editor} firstUnit={free} occupied={items.filter(i => i.id !== editor.panel?.id)} close={()=>setEditor(undefined)} />}
  </section>
}
