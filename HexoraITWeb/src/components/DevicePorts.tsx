import { v4 as uuid } from 'uuid'
import { useEffect, useRef, useState } from 'react'
import { assetsApi } from '../api/resources'
import type { Asset, DevicePort, RackPanel } from '../api/types'
import { useApp } from '../context/useApp'
import { Unplug } from 'lucide-react'
import type { NavigateWorkspace } from '../App'
import { cordColors, useCordColor, useWiring, type Cable } from '../lib/useWiring'
import { tr } from '../i18n'

const field = 'rounded-lg border border-edge-default bg-navy-700 p-2 text-sm text-ink-primary'
const emptyPort = (): DevicePort => ({ description: '', connected: false })
export function PortSections({ value, change }: { value: number | null; change: (size: number | null) => void }) {
  return <div className="flex flex-wrap items-end gap-3">
    <label className="flex min-h-10 items-center gap-2">
      <input type="checkbox" checked={value !== null} onChange={e => change(e.target.checked ? 8 : null)}/>
      {tr('Group ports')}
    </label>
    {value !== null && <label>{tr('Ports per section')}
      <input required type="number" min="1" max="256" className={'block w-24 '+field}
        value={value || ''} onChange={e => change(Number(e.target.value))}/>
    </label>}
  </div>
}

export function PortGrid({ ports, portsPerRow, portsPerSection, select, selected, portKey, onHighlight, links, compact }: { compact?: boolean; portsPerSection?: number | null; portKey?: string; onHighlight?: (key?: string) => void; links?: Map<string,Cable>; portsPerRow?: number | null; ports: DevicePort[]; select?: (index: number) => void; selected?: number }) {
  const [detail, setDetail] = useState<number | null>(null)
  if (!ports.length) return null
  const columns = Math.min(ports.length, Math.max(1, Math.min(256, Math.floor(portsPerRow || 24))))
  const sectionStart = (column: number) => !!portsPerSection && column > 0 && column % portsPerSection === 0
  const gap = compact ? 2 : 4
  const sectionGap = compact ? 8 : 12
  const tracks = Array.from({length: columns}, (_, i) => {
    const extra = sectionStart(i) ? sectionGap : 0
    if (compact===undefined) return (28+extra)+'px'
    return 'minmax('+(19+extra)+'px,'+((compact ? 24 : 28)+extra)+'px)'
  }).join(' ')
  const title = (p: DevicePort, i: number) => [tr('Port') + ' ' + (i + 1),
    links?.get(portKey + ':' + i)?.label || tr(p.connected ? 'Connected port' : 'Free port'), p.description].filter(Boolean).join(' · ')
  return <div className="relative min-w-0">
    <div data-ports className="overflow-x-auto">
    <div className="grid rounded-lg bg-navy-900 p-1.5" style={{ gridTemplateColumns: tracks, gap }}>{ports.map((p, i) => {
      const key = portKey ? portKey + ':' + i : undefined
      const connected = p.connected || (key && links?.has(key))
      return <button key={i} data-port={key} style={sectionStart(i % columns) ? { marginLeft: sectionGap } : undefined} type="button" aria-label={title(p,i)} aria-pressed={select ? selected === i : undefined}
          onFocus={() => {setDetail(i); onHighlight?.(key)}} onBlur={() => {setDetail(null); onHighlight?.()}}
          onMouseEnter={() => {setDetail(i); onHighlight?.(key)}} onMouseLeave={() => {setDetail(null); onHighlight?.()}}
          onKeyDown={e => { if (e.key === 'Escape') setDetail(null) }}
          onClick={() => { setDetail(i); select?.(i) }} className={'relative rounded border pt-1 font-mono hover:border-blue-400 ' + (compact ? 'h-7 text-[10px] ' : 'h-8 text-[11px] ') +
            (selected === i ? 'ring-2 ring-blue-400 ' : '') +
            (connected ? 'border-emerald-500/70 bg-emerald-500/15 text-ink-primary' : 'border-edge-strong bg-navy-800 text-ink-secondary')}>
          <span aria-hidden className={'absolute top-1 left-1/2 h-0.5 w-3 -translate-x-1/2 rounded-full ' +
            (connected ? 'bg-emerald-400' : 'bg-ink-muted/30')}/>
          {p.description.trim() && <span aria-hidden data-port-note className="absolute right-0 top-0 size-1.5 rounded-bl-sm rounded-tr-sm bg-amber-500"/>}
          {i+1}
        </button>
    })}</div></div>
    {detail !== null && ports[detail] && <span role="tooltip" className="pointer-events-none absolute bottom-full left-0 z-30 mb-1 w-max max-w-[min(16rem,42vw)] rounded-md border border-edge-strong bg-navy-900 px-2 py-1 text-xs text-ink-primary shadow-lg wrap-anywhere">{title(ports[detail],detail)}</span>}
  </div>
}

export function PortEditor({ device, panel, organizer = !!panel?.organizer, wired = [], editPanel = false, firstUnit = 1, occupied = [], close }: {
  device: Asset; wired?: number[]; panel?: RackPanel; organizer?:boolean; editPanel?: boolean; firstUnit?: number; occupied?: { first: number; height: number }[]; close: () => void
}) {
  const { reloadAssets } = useApp()
  const original = editPanel ? panel?.ports ?? [] : device.ports ?? []
  const [version] = useState(device.hardwareVersion ?? 0)
  const [panels] = useState(device.panels ?? [])
  const [ports, setPorts] = useState(original)
  const [portsPerSection, setPortsPerSection] = useState((editPanel ? panel : device)?.portsPerSection ?? null)
  const [portsPerRow, setPortsPerRow] = useState((editPanel ? panel : device)?.portsPerRow ?? 24)
  const generic = !editPanel && device.type !== 'Switch'
  const [count, setCount] = useState(original.length || (generic ? 1 : 24))
  const [active, setActive] = useState(0)
  const [name, setName] = useState(panel?.name ?? (organizer ? tr('Cable organizer') : ''))
  const [first, setFirst] = useState(panel?.firstUnit ?? firstUnit)
  const [height, setHeight] = useState(panel?.height ?? 1)
  const [managed, setManaged] = useState(!!device.managedSwitch)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => { const dialog = ref.current!; dialog.showModal(); return () => dialog.close() }, [])
  const shown = Array.from({ length: Math.min(256, Math.max(0, count)) }, (_, i) => {
    const port = ports[i] ?? emptyPort()
    return wired.includes(i+1) ? { ...port, connected: true } : port
  })
  function updatePort(change: Partial<DevicePort>) {
    setPorts(old => {
      const next = Array.from({ length: Math.max(old.length, active + 1) }, (_, i) => old[i] ?? emptyPort())
      next[active] = { ...next[active]!, ...change }
      return next
    })
  }
  const collision = editPanel && occupied.some(item => item.first < first + height && first < item.first + item.height)
  async function save() {
    if (collision) return
    if (wired.some(n => n > count)) { setError(tr('Disconnect cables first')); return }
    const loss = count < original.length
    if (busy || (loss && !window.confirm(tr('Confirm port reduction')))) return
    setBusy(true)
    setError('')
    try {
      const item: RackPanel = organizer
        ? {id:panel?.id ?? uuid(), name:name.trim(), firstUnit:first, height:1, ports:[], organizer:true}
        : { id: panel?.id ?? uuid(), name: name.trim(), firstUnit: first, height, portsPerRow, portsPerSection, ports: shown }
      await assetsApi.hardware(device.id, { version, portsPerSection: editPanel ? undefined : portsPerSection, portsPerRow: editPanel ? undefined : portsPerRow, managedSwitch: !editPanel && !generic && managed, ports: editPanel ? [] : shown,
        panels: editPanel ? [...panels.filter(p => p.id !== item.id), item] : [], confirmLoss: loss })
      await reloadAssets()
      close()
    } catch { setError(tr('Hardware save failed') + (loss ? ' ' + tr('Disconnect cables first') : '')); await reloadAssets().catch(() => {}) }
    finally { setBusy(false) }
  }
  return <dialog ref={ref} aria-label={tr(organizer ? 'Cable organizer' : editPanel ? 'PatchPanel' : generic ? 'RJ45 settings' : 'Switch settings')} onCancel={e => { e.preventDefault(); if (!busy) close() }}
    className="m-auto max-h-[85dvh] w-[min(94vw,53rem)] overflow-auto rounded-xl border border-edge-strong bg-navy-800 p-5 text-ink-primary backdrop:bg-black/60">
    <form className="space-y-4" onSubmit={e => { e.preventDefault(); void save() }}>
      <h3 className="font-semibold">{organizer ? tr('Cable organizer')+' · 1U' : editPanel ? tr('PatchPanel') : device.name}</h3>
      {editPanel ? <div className="flex flex-wrap gap-3">
        <label>{tr('Name')}<input required maxLength={120} className={'block '+field} value={name} onChange={e => setName(e.target.value)} /></label>
        <label>{tr('First unit')}<input required type="number" min="1" max={device.rackUnits ?? 1} className={'block w-20 '+field} value={first || ''} onChange={e => setFirst(Number(e.target.value))} /></label>
        {!organizer && <label>{tr('Height (U)')}<input required type="number" min="1" max={(device.rackUnits ?? 1)-first+1} className={'block w-20 '+field} value={height || ''} onChange={e => setHeight(Number(e.target.value))} /></label>}
      </div> : generic ? null : <label>{tr('Switch mode')}<select value={managed ? 'managed' : 'unmanaged'} className={'block '+field} onChange={e => setManaged(e.target.value === 'managed')}>
        <option value="managed">{tr('Managed switch')}</option><option value="unmanaged">{tr('Unmanaged switch')}</option></select></label>}
      {!organizer && <><div className="flex flex-wrap gap-4">
      <label className="block">{tr(generic ? 'RJ45 interfaces' : 'Port count')}<input required type="number" min={generic ? 0 : 1} max="256" className={'block w-24 '+field}
        value={generic ? count : count || ''} onChange={e => { const n = Number(e.target.value); setCount(n); setActive(i => Math.max(0, Math.min(i,n-1))) }} /></label>
      <label>{tr('Ports per row')}<input required type="number" min="1" max="256" className={'block w-24 '+field}
        value={portsPerRow || ''} onChange={e => setPortsPerRow(Number(e.target.value))}/></label>
      <PortSections value={portsPerSection} change={setPortsPerSection}/>
      </div>
      {shown.some(p=>p.description.trim()) && <div className="flex items-center gap-1 text-xs text-ink-secondary">
        <span className="size-2 rounded-sm bg-amber-500"/>{tr('Port note')}</div>}
      <PortGrid portsPerSection={portsPerSection} portsPerRow={portsPerRow} ports={shown} select={setActive} selected={active} />
      {shown[active] && <fieldset className="space-y-2 rounded-lg border border-edge-default p-3"><legend>{tr('Port')} {active+1}</legend>
        <label className="block">{tr('Port description')}<input maxLength={250} className={'block w-full '+field}
          value={shown[active].description} onChange={e => updatePort({description:e.target.value})} /></label>
        <label><input type="checkbox" disabled={wired.includes(active+1)} checked={shown[active].connected} onChange={e => updatePort({connected:e.target.checked})} /> {tr('Connected port')}</label>
        {wired.includes(active+1) && <p className="text-xs text-ink-secondary">{tr('Wired by patch cord')}</p>}
      </fieldset>}</>}
      {collision && <p role="status" className="text-sm text-amber-400">{tr('Rack units occupied')}</p>}
      {error && <p role="alert" className="text-sm text-red-400">{error}</p>}
      <div className="flex gap-2"><button type="submit" className={field} disabled={busy || collision}>{tr('Save')}</button>
        <button type="button" className={field} disabled={busy} onClick={close}>{tr('Cancel')}</button></div>
    </form>
  </dialog>
}

export function DevicePorts({ device, navigate }: { device: Asset; navigate: NavigateWorkspace }) {
  const { canWrite } = useApp()
  const [edit, setEdit] = useState(false)
  const [source, setSource] = useState<number>()
  const [targetId,setTargetId] = useState('')
  const [targetPort,setTargetPort] = useState(0)
  const [color,chooseColor] = useCordColor()
  const wiring = useWiring(device.id)
  const { links,byId,mounted,busy } = wiring
  const writable = canWrite('assets',device.id)
  const rack = device.type === 'Rack'
  const isSwitch = device.type === 'Switch'
  const ports = device.ports ?? []
  const cables = wiring.cables.filter(c=>c.data.sourceId===device.id || c.data.switchId===device.id)
  const targets = [...byId.values()].filter(a => a.id !== device.id && (isSwitch || a.type === 'Switch') && a.ports?.length && canWrite('assets',a.id))
    .sort((a,b)=>a.name.localeCompare(b.name))
  const target = targets.find(a=>a.id===targetId)
  const mount = mounted.get(device.id)
  if (rack && !cables.length && !wiring.error) return null
  if (!rack && !writable && !ports.length && !mount) return null
  const picked = source && links.get(device.id+':'+(source-1))
  const settings = isSwitch ? 'Switch settings' : 'RJ45 settings'
  return <section className="min-w-0 space-y-3 rounded-xl border border-edge-default bg-navy-800 p-4 text-sm">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <strong>{rack ? tr('Patch cords') : isSwitch ? tr(device.managedSwitch ? 'Managed switch' : 'Unmanaged switch') : tr('RJ45 interfaces')} · {rack ? cables.length : ports.length}</strong>
      {!rack && writable && <button className={field} onClick={() => setEdit(true)}>{tr(settings)}</button>}
    </div>
    {mount && <button className="text-xs text-ink-link" onClick={()=>navigate('asset-detail',mount.sourceId,{section:'rack'})}>
      {tr('Mounted in')} · {byId.get(mount.sourceId)?.name} · U{mount.firstUnit}</button>}
    {wiring.error && <p role="alert" className="text-xs text-red-500">{wiring.error} <button onClick={wiring.refresh}>{tr('Retry')}</button></p>}
    <PortGrid portsPerSection={device.portsPerSection} portsPerRow={device.portsPerRow} portKey={device.id}
      links={links} ports={ports} selected={source ? source-1 : undefined}
      select={i=>{setSource(source===i+1 ? undefined : i+1);setTargetPort(0)}}/>
    {writable && !!ports.length && !source && <p className="text-xs text-ink-muted">{tr('Select RJ45 port')}</p>}
    {writable && source && !picked && ports[source-1] && wiring.graph && <div className="space-y-2 rounded-lg border border-edge-default p-3">
      <strong>{tr('Port')} {source}</strong>
      <div className="flex flex-wrap gap-2">
        <select className={'min-w-0 max-w-full '+field} aria-label={tr('Target device')} value={targetId}
          onChange={e=>{setTargetId(e.target.value); setTargetPort(0)}}>
          <option value="">{tr(isSwitch ? 'Target device' : 'Select switch')}</option>
          {targets.map(a=><option key={a.id} value={a.id}>{[a.name,a.ip,byId.get(mounted.get(a.id)?.sourceId ?? '')?.name].filter(Boolean).join(' · ')}</option>)}
        </select>
        <select aria-label={tr('Target port')} className={field} value={targetPort} onChange={e=>setTargetPort(Number(e.target.value))}>
          <option value={0}>{tr('Target port')}</option>
          {target?.ports?.map((port,n)=><option key={n} value={n+1} disabled={links.has(target.id+':'+n)}>
            {n+1} {port.description} {port.connected ? '●' : ''}</option>)}
        </select>
      </div>
      <CordPalette color={color} choose={chooseColor}/>
      <button className={field+' disabled:opacity-50'} disabled={busy || !target || !targetPort || links.has(targetId+':'+(targetPort-1))}
        onClick={async()=>{if (target && await wiring.connect({asset:device,port:source},{asset:target,port:targetPort},color)) setSource(undefined)}}>
        {tr('Connect ports')}</button>
    </div>}
    <div className="max-h-64 divide-y divide-edge-default overflow-auto">
      {cables.filter(c=>!picked || c===picked).map(c=>{
        const local = c.data.sourceId===device.id
        const remote = local ? c.data.switchId : c.data.sourceId
        return <div key={c.from} className="flex items-center gap-2 py-2 text-xs">
          <span className="size-2.5 shrink-0 rounded-full" style={{background:cordColors[c.data.color]}}/>
          <span>{rack ? byId.get(device.id)?.panels?.find(p=>p.id===c.data.panelId)?.name : tr('Port')} {local ? c.data.sourcePort : c.data.switchPort}</span>
          <span>↔</span>
          <button className="min-w-0 flex-1 text-left text-ink-link wrap-anywhere" onClick={()=>navigate('asset-detail',remote,byId.get(remote)?.type==='Rack' ? {section:'rack'} : undefined)}>
            {local ? c.targetLabel : c.sourceLabel}</button>
          {wiring.canDisconnect(c) && <button disabled={busy} aria-label={tr('Disconnect cable')+' · '+c.label} className="p-2 text-red-500"
            onClick={()=>{if(window.confirm(c.label+'\n'+tr('Disconnect cable')+'?')) void wiring.disconnect(c)}}><Unplug size={15}/></button>}
        </div>
      })}
    </div>
    {edit && <PortEditor device={device} wired={wiring.wired(device.id)} close={()=>{setEdit(false);setSource(undefined);wiring.refresh()}}/>}
  </section>
}

export function CordPalette({color,choose}:{color:number;choose:(index:number)=>void}) {
  return <div className="flex items-center gap-1">
    {cordColors.map((value,n) => <button key={value} aria-pressed={color===n} aria-label={tr('Cable color')+' '+(n+1)}
      onClick={()=>choose(n)} className="grid size-6 place-items-center rounded-full">
      <span className={'size-4 rounded-full '+(color===n ? 'ring-2 ring-ink-primary ring-offset-2 ring-offset-navy-800' : '')} style={{background:value}}/>
    </button>)}
  </div>
}
