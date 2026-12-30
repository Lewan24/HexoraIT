import { PortSections } from './DevicePorts'
import { MentionField } from './Discussion'
import { tr, useLocale } from '../i18n'
import { useState, useEffect, useRef } from 'react'
import { X, Star, Loader2 } from 'lucide-react'
import type { Asset, AssetType, AssetStatus } from '../api/types'
import { useApp } from '../context/useApp'
import { useLocations } from '../lib/useLocations'
import { ASSET_TYPES, ASSET_STATUSES, CRITICALITIES } from '../lib/assetOptions'

function suggestions(type: AssetType) {
  switch (type) {
    case 'Server': case 'Laptop': case 'Workstation': case 'VirtualMachine': return ['Processor', 'RAM', 'Disk capacity', 'Operating system']
    case 'Phone': case 'Tablet': return ['Model', 'Operating system', 'Disk capacity']
    case 'Monitor': return ['Model', 'Screen size', 'Resolution']
    case 'Switch': case 'Router': case 'Firewall': case 'Network': case 'AP': return ['Model', 'Port count', 'Firmware']
    case 'Rack': return ['Model']
    case 'PatchPanel': case 'NetworkOutlet': return ['Port count', 'Model']
    case 'UPS': return ['Model', 'Rated power', 'Battery type']
    case 'Storage': case 'Recorder': return ['Model', 'Disk capacity', 'Disk count']
    case 'Camera': return ['Model', 'Resolution', 'Firmware']
    default: return ['Model', 'Firmware']
  }
}

interface AssetFormProps {
  defaultLocation?: string
  initial?: Asset
  onSave: (data: Omit<Asset, 'id' | 'updatedAt'>) => Promise<void>
  onClose: () => void
}

export default function AssetForm({ initial, defaultLocation, onSave, onClose }: AssetFormProps) {
  useLocale()
  const { currentOrg, assets } = useApp()
  const { places, failed } = useLocations(currentOrg?.id)
  const legacy = !initial?.locationId && initial?.location
  const [choice, setChoice] = useState(initial?.locationId ?? defaultLocation ?? (legacy ? 'legacy' : ''))
  const [form, setForm] = useState({
    name: initial?.name ?? '',
    type: initial?.type ?? 'Server' as AssetType,
    status: initial?.status ?? 'online' as AssetStatus,
    owner: initial?.owner ?? '',
    technicalOwner: initial?.technicalOwner ?? '',
    criticality: initial?.criticality ?? 'Unspecified',
    ip: initial?.ip ?? '',
    serial: initial?.serial ?? '',
    notes: initial?.notes ?? '',
    tags: initial?.tags ?? [],
    starred: initial?.starred ?? false,
  })
  const [managed, setManaged] = useState(false)
  const [portsPerSection, setPortsPerSection] = useState<number | null>(null)
  const [portsPerRow, setPortsPerRow] = useState(24)
  const [portCount, setPortCount] = useState(24)
  const [interfaces,setInterfaces] = useState(0)
  const [rackSet,setRackSet] = useState(initial?.rackSet ?? '')
  const [rackPosition,setRackPosition] = useState(initial?.rackPosition ?? 1)
  const [rackUnits, setRackUnits] = useState(initial?.rackUnits?.toString() ?? '')
  const [specs, setSpecs] = useState(initial?.specifications ?? [])
  const [tagInput, setTagInput] = useState('')
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [submitting, setSubmitting] = useState(false)
  const firstRef = useRef<HTMLInputElement>(null)

  useEffect(() => { firstRef.current?.focus() }, [])

  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && !submitting) onClose() }
    window.addEventListener('keydown', handleKey)
    return () => window.removeEventListener('keydown', handleKey)
  }, [onClose, submitting])

  const set = (key: string, value: unknown) => {
    setForm(prev => ({
      ...prev,
      [key]: value
    }))

    setErrors(prev => ({
      ...prev,
      [key]: ''
    }))
  }

  const addTag = () => {
    const t = tagInput.trim().toLowerCase()
    if (t && t.length <= 100 && form.tags.length < 100 && !form.tags.includes(t)) set('tags', [...form.tags, t])
    setTagInput('')
  }

  const validate = () => {
    const e: Record<string, string> = {}
    if (!form.name.trim()) e.name = tr("Required")
    if (!form.owner.trim()) e.owner = tr("Required")
    if (form.ip && !/^[\d.]+$/.test(form.ip)) e.ip = tr("Invalid IP")
    if (form.type === 'Rack' && (!Number.isInteger(Number(rackUnits)) || Number(rackUnits) < 1 || Number(rackUnits) > 100))
      e.rackUnits = tr('Enter 1 to 100 units')
    if (!initial && form.type === 'Switch' && ((portsPerSection !== null && (!Number.isInteger(portsPerSection) || portsPerSection < 1 || portsPerSection > 256)) || !Number.isInteger(portsPerRow) || portsPerRow < 1 || portsPerRow > 256 || !Number.isInteger(portCount) || portCount < 1 || portCount > 256)) e.ports = tr('Enter port count')
    if (form.type === 'Rack' && rackSet.trim() && (!Number.isInteger(rackPosition) || rackPosition < 1 || rackPosition > 999)) e.rackPosition = tr('Required')
    if (!initial && (!Number.isInteger(interfaces) || interfaces < 0 || interfaces > 256)) e.ports = tr('Enter port count')
    const names = specs.map(s => s.label.trim().toUpperCase())
    if (names.some((n, i) => !n || names.indexOf(n) !== i || !specs[i]?.value.trim()))
      e.specifications = tr('Enter a unique name and a value for each field.')
    setErrors(e)
    return Object.keys(e).length === 0
  }

  // Stays open on failure — the error toast (fired by AppProvider's `guarded`
  // wrapper) tells the user what happened, and their input isn't lost.
  const handleSubmit = async () => {
    if (!validate() || submitting) return
    setSubmitting(true)
    try {
      const place = places?.find(p => p.id === choice)
      const locationId = choice && choice !== 'legacy' ? choice : null
      const location = place?.path ?? (choice ? initial?.location ?? '' : '')
      const specifications = specs.map(s => ({ label: s.label.trim(), value: s.value.trim() }))
      await onSave({ ...form,
        rackSet: form.type === 'Rack' && rackSet.trim() ? rackSet.trim() : null,
        rackPosition: form.type === 'Rack' && rackSet.trim() ? rackPosition : null,
        ...(!initial && form.type !== 'Switch' && form.type !== 'Rack' ? {
          ports: Array.from({length:interfaces},()=>({description:'',connected:false}))
        } : {}), ...(!initial && form.type === 'Switch' ? {
        managedSwitch: managed, portsPerSection, portsPerRow, ports: Array.from({length:portCount}, () => ({ description:'', connected:false }))
      } : {}), rackUnits: form.type === 'Rack' ? Number(rackUnits) : null, specifications, location, locationId, originalLocation: initial?.originalLocation ??
        (locationId || legacy ? initial?.location ?? '' : null) })
    } catch {
      // error toast already shown by context; keep modal open so nothing is lost
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4" onClick={() => !submitting && onClose()}>
      <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" />
      <div
        role="dialog" aria-modal="true" aria-labelledby="asset-form-title"
        className="relative bg-navy-800 border border-edge-strong rounded-2xl shadow-2xl w-full max-w-lg overflow-hidden"
        style={{ animation: 'modalIn 0.18s ease-out' }}
        onClick={e => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-edge-subtle">
          <div>
            <h2 id="asset-form-title" className="text-sm font-semibold text-ink-primary">{initial ? tr("Edit Asset") : tr("Add New Asset")}</h2>
            <p className="text-[11px] text-ink-muted mt-0.5">{initial ? tr("Editing {{value1}}", { value1: initial.name }) : tr("Register a new infrastructure asset")}</p>
          </div>
          <button onClick={() => !submitting && onClose()} disabled={submitting} className="p-1.5 rounded-lg text-ink-muted hover:text-ink-primary hover:bg-navy-700 transition-colors disabled:opacity-40"><X size={15} /></button>
        </div>

        {/* Body */}
        <div className="px-6 py-5 space-y-4 max-h-[60vh] overflow-y-auto">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={tr("Asset Name *")} error={errors.name}>
              <input ref={firstRef} value={form.name} onChange={e => set('name', e.target.value)}
                placeholder={tr("e.g. SRV-PROD-03")} maxLength={200} className={input(errors.name)} disabled={submitting} />
            </Field>
            <Field label={tr("IP Address")} error={errors.ip}>
              <input value={form.ip} onChange={e => set('ip', e.target.value)}
                placeholder={tr("e.g. 10.0.1.12")} maxLength={45} className={input(errors.ip)} disabled={submitting} />
            </Field>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={tr("Type")}>
              <select value={form.type} onChange={e => set('type', e.target.value)} className={input()} disabled={submitting}>
                {ASSET_TYPES.filter(t => t !== 'PatchPanel' || initial?.type === t).map(t => <option key={t} value={t}>{tr(t)}</option>)}
              </select>
            </Field>
            <Field label={tr("Status")}>
              <select value={form.status} onChange={e => set('status', e.target.value)} className={input()} disabled={submitting}>
                {form.status === 'unknown' && <option value="unknown" disabled>{tr('asset-status-unknown')}</option>}
                {ASSET_STATUSES.map(s => <option key={s} value={s}>{tr('asset-status-' + s)}</option>)}
              </select>
            </Field>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={tr("Location")} error={failed ? tr('Location operation failed') : undefined}>
              <select aria-label={tr('Location')} value={choice} onChange={e => setChoice(e.target.value)}
                className={input()} disabled={submitting || !places}>
                <option value="">{tr('No location')}</option>
                {legacy && <option value="legacy" disabled>{tr('Previous description')} · {legacy}</option>}
                {choice && choice !== 'legacy' && !places?.some(p => p.id === choice) &&
                  <option value={choice} disabled>{initial?.location}</option>}
                {places?.map(p => <option key={p.id} value={p.id}>{p.path}</option>)}
              </select>
            </Field>
            <Field label={tr("Owner *")} error={errors.owner}>
              <input value={form.owner} onChange={e => set('owner', e.target.value)}
                placeholder={tr("e.g. John Doe")} maxLength={200} className={input(errors.owner)} disabled={submitting} />
            </Field>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={tr('Technical owner')}>
              <input aria-label={tr('Technical owner')} value={form.technicalOwner} disabled={submitting} maxLength={200}
                placeholder={tr('Person or team')} onChange={e => set('technicalOwner', e.target.value)} className={input()} />
            </Field>
            <Field label={tr('Criticality')}>
              <select aria-label={tr('Criticality')} value={form.criticality} onChange={e => set('criticality', e.target.value)} className={input()} disabled={submitting}>
                {CRITICALITIES.map(level => <option key={level} value={level}>{tr('criticality-' + level)}</option>)}
              </select>
            </Field>
          </div>

          {!initial && form.type === 'Switch' && <div className="grid gap-3 sm:grid-cols-2">
            <label>{tr('Switch mode')}<select className={input()} value={managed ? 'managed':'unmanaged'} onChange={e=>setManaged(e.target.value==='managed')}>
              <option value="managed">{tr('Managed switch')}</option><option value="unmanaged">{tr('Unmanaged switch')}</option></select></label>
            <Field label={tr('Ports per row')}><input required type="number" aria-label={tr('Ports per row')} min="1" max="256" className={input()} value={portsPerRow||''} onChange={e=>setPortsPerRow(Number(e.target.value))}/></Field>
            <PortSections value={portsPerSection} change={setPortsPerSection}/>
            <Field label={tr('Port count')} error={errors.ports}><input type="number" aria-label={tr('Port count')} min="1" max="256" className={input()} value={portCount||''} onChange={e=>setPortCount(Number(e.target.value))}/></Field>
          </div>}
          {!initial && !['Switch','Rack'].includes(form.type) && <Field label={tr('RJ45 interfaces')} error={errors.ports}>
            <input type="number" aria-label={tr('RJ45 interfaces')} min="0" max="256" className={input()} value={interfaces || ''}
              placeholder="0" onChange={e=>setInterfaces(Number(e.target.value))}/>
          </Field>}
          {form.type === 'Rack' && <div className="space-y-2">
            <Field label={tr('Rack set')}>
              <input list="rack-sets" maxLength={80} aria-label={tr('Rack set')} className={input()} value={rackSet} onChange={e=>setRackSet(e.target.value)}/>
              <datalist id="rack-sets">{[...new Set(assets.filter(a=>a.type==='Rack' && a.rackSet).map(a=>a.rackSet!))].map(s=><option key={s} value={s}/>)}</datalist>
            </Field>
            <p className="text-xs text-ink-muted">{tr('Rack set hint')}</p>
            {rackSet.trim() && <Field label={tr('Position from left')} error={errors.rackPosition}>
              <input type="number" min="1" max="999" aria-label={tr('Position from left')} className={input()} value={rackPosition||''} onChange={e=>setRackPosition(Number(e.target.value))}/>
            </Field>}
          </div>}
          {form.type === 'Rack' && <Field label={tr('Capacity (U)')} error={errors.rackUnits}>
            <input aria-label={tr('Capacity (U)')} type="number" min="1" max="100" value={rackUnits}
              onChange={e => setRackUnits(e.target.value)} className={input(errors.rackUnits)} disabled={submitting} />
          </Field>}
          <Field label={tr("Serial Number")}>
            <input value={form.serial} onChange={e => set('serial', e.target.value)}
              placeholder={tr("e.g. BCZK1234567")} maxLength={200} className={input() + ' font-mono'} disabled={submitting} />
          </Field>

          <fieldset className="space-y-2" disabled={submitting}>
            <legend className="text-xs font-medium text-ink-secondary">{tr('Specifications')}</legend>
            {specs.map((spec, i) => <div key={i} className="flex items-center gap-2">
              <input aria-label={tr('Field name')} placeholder={tr('Field name')} maxLength={80}
                value={spec.label} className={input() + ' min-w-0'} onChange={e =>
                  setSpecs(specs.map((s, j) => i === j ? { ...s, label: e.target.value } : s))} />
              <input aria-label={tr('Value')} placeholder={tr('Value')} maxLength={1000}
                value={spec.value} className={input() + ' min-w-0'} onChange={e =>
                  setSpecs(specs.map((s, j) => i === j ? { ...s, value: e.target.value } : s))} />
              <button type="button" className="rounded-lg p-2 text-ink-muted hover:bg-navy-700" aria-label={tr('Remove') + ' ' + spec.label}
                onClick={() => setSpecs(specs.filter((_, j) => j !== i))}><X size={14} /></button>
            </div>)}
            {specs.length < 40 && <div className="flex flex-wrap gap-1.5">
              {[...suggestions(form.type).map(key => tr(key)), ''].filter(label => !label || !specs.some(s => s.label === label))
                .map(label => <button type="button" key={label} className="rounded-lg border border-edge-default px-2.5 py-1.5 text-xs text-ink-link hover:bg-navy-700"
                  onClick={() => setSpecs([...specs, { label, value: '' }])}>+ {label || tr('Custom field')}</button>)}
            </div>}
            {errors.specifications && <p role="alert" className="text-xs text-red-400">{errors.specifications}</p>}
          </fieldset>

          <Field label={tr("Tags")}>
            <div className="flex flex-wrap gap-1.5 mb-2">
              {form.tags.map(t => (
                <span key={t} className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-navy-700 border border-edge-subtle text-[11px] text-ink-secondary font-mono">
                  {t}
                  <button type="button" onClick={() => set('tags', form.tags.filter(x => x !== t))} className="text-ink-muted hover:text-red-400 transition-colors ml-0.5" disabled={submitting}>×</button>
                </span>
              ))}
            </div>
            <div className="flex gap-2">
              <input value={tagInput} onChange={e => setTagInput(e.target.value)}
                onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); addTag() } }}
                placeholder={tr("Add tag and press Enter")} maxLength={100} className={input() + ' flex-1'} disabled={submitting} />
              <button type="button" onClick={addTag} disabled={submitting} className="px-3 py-2 rounded-lg bg-navy-700 border border-edge-default text-ink-secondary text-xs hover:bg-navy-600 transition-colors disabled:opacity-40">{tr("Add")}</button>
            </div>
          </Field>

          <Field label={tr("Notes")}>
            <MentionField resource="assets" recordId={initial?.id} value={form.notes} onChange={e => set('notes', e.target.value)}
              placeholder={tr("Any relevant notes…")} rows={3}
              maxLength={100000} className={input() + ' resize-none leading-relaxed'} disabled={submitting} />
          </Field>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between px-6 py-4 border-t border-edge-subtle bg-navy-900/50">
          <label className="flex items-center gap-2 cursor-pointer">
            <div onClick={() => !submitting && set('starred', !form.starred)} className={`w-4 h-4 rounded border flex items-center justify-center cursor-pointer transition-all ${form.starred ? 'bg-yellow-500/20 border-yellow-500/50' : 'border-edge-strong'}`}>
              {form.starred && <Star size={10} className="text-yellow-400 fill-yellow-400" />}
            </div>
            <span className="text-xs text-ink-secondary">{tr("Add to favorites")}</span>
          </label>
          <div className="flex gap-2">
            <button onClick={() => !submitting && onClose()} disabled={submitting} className="px-4 py-2 rounded-lg bg-navy-700 hover:bg-navy-600 text-ink-secondary text-xs transition-colors border border-edge-default disabled:opacity-40">{tr("Cancel")}</button>
            <button onClick={handleSubmit} disabled={submitting} className="px-4 py-2 rounded-lg bg-blue-500 hover:bg-blue-400 active:scale-95 text-white text-xs font-medium transition-all disabled:opacity-60 flex items-center gap-1.5" style={{ boxShadow: '0 1px 12px rgba(37,99,235,0.35)' }}>
              {submitting && <Loader2 size={12} className="animate-spin" />}
              {submitting ? tr("Saving…") : initial ? tr("Save Changes") : tr("Create Asset")}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}

function Field({ label, error, children }: { label: string; error?: string; children: React.ReactNode }) {
  useLocale()
  return (
    <div>
      <label className="block text-[11px] font-medium text-ink-secondary mb-1.5">{label}</label>
      {children}
      {error && <p className="text-[10px] text-red-400 mt-1">{error}</p>}
    </div>
  )
}

function input(error?: string) {
  return `w-full px-3 py-2 rounded-lg bg-navy-700 border text-ink-primary text-xs placeholder:text-ink-muted focus:outline-none transition-colors disabled:opacity-50 ${error ? 'border-red-500/50 focus:border-red-500' : 'border-edge-default focus:border-blue-500'}`
}

