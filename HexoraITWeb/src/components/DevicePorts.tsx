import { v4 as uuid } from 'uuid'
import { useEffect, useRef, useState } from 'react'
import { assetsApi } from '../api/resources'
import type { Asset, DevicePort, RackPanel } from '../api/types'
import { useApp } from '../context/useApp'
import { tr } from '../i18n'

const field = 'rounded-lg border border-edge-default bg-navy-700 p-2 text-sm text-ink-primary'
const emptyPort = (): DevicePort => ({ description: '', connected: false })
export function PortGrid({ ports, select, selected }: { ports: DevicePort[]; select?: (index: number) => void; selected?: number }) {
  const [detail, setDetail] = useState<number | null>(null)
  if (!ports.length) return null
  return <div>
    <div className="flex flex-wrap gap-1">{ports.map((p, i) => {
      const title = [tr('Port') + ' ' + (i + 1), tr(p.connected ? 'Connected port' : 'Free port'), p.description].filter(Boolean).join(' · ')
      return <span key={i} className="relative inline-flex">
        <button type="button" aria-label={title} aria-pressed={selected === i}
          onFocus={() => setDetail(i)} onBlur={() => setDetail(null)} onMouseEnter={() => setDetail(i)} onMouseLeave={() => setDetail(null)}
          onKeyDown={e => { if (e.key === 'Escape') setDetail(null) }}
          onClick={() => { setDetail(i); select?.(i) }} className={'min-h-7 min-w-8 rounded border px-1 text-xs font-mono ' +
          (selected === i ? 'ring-2 ring-blue-400 ' : '') +
          (p.connected ? 'border-emerald-500 bg-emerald-500/20 text-emerald-300' : 'border-edge-strong bg-navy-800 text-ink-muted')}>
          {i + 1}{p.connected && '●'}</button>
        {detail === i && <span role="tooltip" className="pointer-events-none absolute bottom-full left-0 z-30 mb-1 w-max max-w-36 rounded-md border border-edge-strong bg-navy-900 px-2 py-1 text-xs text-ink-primary shadow-lg wrap-anywhere">{title}</span>}
      </span>
    })}</div>
  </div>
}

export function PortEditor({ device, panel, editPanel = false, firstUnit = 1, occupied = [], close }: {
  device: Asset; panel?: RackPanel; editPanel?: boolean; firstUnit?: number; occupied?: { first: number; height: number }[]; close: () => void
}) {
  const { reloadAssets } = useApp()
  const original = editPanel ? panel?.ports ?? [] : device.ports ?? []
  const [version] = useState(device.hardwareVersion ?? 0)
  const [panels] = useState(device.panels ?? [])
  const [ports, setPorts] = useState(original)
  const [count, setCount] = useState(original.length || 24)
  const [active, setActive] = useState(0)
  const [name, setName] = useState(panel?.name ?? '')
  const [first, setFirst] = useState(panel?.firstUnit ?? firstUnit)
  const [height, setHeight] = useState(panel?.height ?? 1)
  const [managed, setManaged] = useState(!!device.managedSwitch)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => { const dialog = ref.current!; dialog.showModal(); return () => dialog.close() }, [])
  const shown = Array.from({ length: Math.min(256, Math.max(0, count)) }, (_, i) => ports[i] ?? emptyPort())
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
    const loss = count < original.length
    if (busy || (loss && !window.confirm(tr('Confirm port reduction')))) return
    setBusy(true)
    setError('')
    try {
      const item: RackPanel = { id: panel?.id ?? uuid(), name: name.trim(), firstUnit: first, height, ports: shown }
      await assetsApi.hardware(device.id, { version, managedSwitch: editPanel ? false : managed, ports: editPanel ? [] : shown,
        panels: editPanel ? [...panels.filter(p => p.id !== item.id), item] : [], confirmLoss: loss })
      await reloadAssets()
      close()
    } catch { setError(tr('Hardware save failed')); await reloadAssets().catch(() => {}) }
    finally { setBusy(false) }
  }
  return <dialog ref={ref} aria-label={tr(editPanel ? 'PatchPanel' : 'Switch settings')} onCancel={e => { e.preventDefault(); if (!busy) close() }}
    className="m-auto max-h-[85dvh] w-[min(94vw,42rem)] overflow-auto rounded-xl border border-edge-strong bg-navy-800 p-5 text-ink-primary backdrop:bg-black/60">
    <form className="space-y-4" onSubmit={e => { e.preventDefault(); void save() }}>
      <h3 className="font-semibold">{editPanel ? tr('PatchPanel') : device.name}</h3>
      {editPanel ? <div className="flex flex-wrap gap-3">
        <label>{tr('Name')}<input required maxLength={120} className={'block '+field} value={name} onChange={e => setName(e.target.value)} /></label>
        <label>{tr('First unit')}<input required type="number" min="1" max={device.rackUnits ?? 1} className={'block w-20 '+field} value={first || ''} onChange={e => setFirst(Number(e.target.value))} /></label>
        <label>{tr('Height (U)')}<input required type="number" min="1" max={(device.rackUnits ?? 1)-first+1} className={'block w-20 '+field} value={height || ''} onChange={e => setHeight(Number(e.target.value))} /></label>
      </div> : <label>{tr('Switch mode')}<select value={managed ? 'managed' : 'unmanaged'} className={'block '+field} onChange={e => setManaged(e.target.value === 'managed')}>
        <option value="managed">{tr('Managed switch')}</option><option value="unmanaged">{tr('Unmanaged switch')}</option></select></label>}
      <label className="block">{tr('Port count')}<input required type="number" min="1" max="256" className={'block w-24 '+field}
        value={count || ''} onChange={e => { const n = Number(e.target.value); setCount(n); setActive(i => Math.max(0, Math.min(i,n-1))) }} /></label>
      <PortGrid ports={shown} select={setActive} selected={active} />
      {shown[active] && <fieldset className="space-y-2 rounded-lg border border-edge-default p-3"><legend>{tr('Port')} {active+1}</legend>
        <label className="block">{tr('Port description')}<input maxLength={250} className={'block w-full '+field}
          value={shown[active].description} onChange={e => updatePort({description:e.target.value})} /></label>
        <label><input type="checkbox" checked={shown[active].connected} onChange={e => updatePort({connected:e.target.checked})} /> {tr('Connected port')}</label>
      </fieldset>}
      {collision && <p role="status" className="text-sm text-amber-400">{tr('Rack units occupied')}</p>}
      {error && <p role="alert" className="text-sm text-red-400">{error}</p>}
      <div className="flex gap-2"><button type="submit" className={field} disabled={busy || collision}>{tr('Save')}</button>
        <button type="button" className={field} disabled={busy} onClick={close}>{tr('Cancel')}</button></div>
    </form>
  </dialog>
}

export function SwitchPorts({ device }: { device: Asset }) {
  const { canWrite } = useApp()
  const [edit, setEdit] = useState(false)
  return <section className="space-y-2 rounded-xl border border-edge-default bg-navy-800 p-4">
    <div className="flex items-center justify-between"><strong>{tr(device.managedSwitch ? 'Managed switch' : 'Unmanaged switch')}</strong>
      {canWrite('assets',device.id) && <button className={field} onClick={() => setEdit(true)}>{tr('Switch settings')}</button>}</div>
    <PortGrid ports={device.ports ?? []} />
    {edit && <PortEditor device={device} close={() => setEdit(false)} />}
  </section>
}
