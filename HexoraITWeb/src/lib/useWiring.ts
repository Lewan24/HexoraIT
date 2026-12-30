import { useCallback, useEffect, useMemo, useState } from 'react'
import { assetsApi } from '../api/resources'
import type { Asset, NetworkCable, Wiring } from '../api/types'
import { useApp } from '../context/useApp'
import { tr } from '../i18n'

export const cordColors = ['#0284c7', '#ea580c', '#059669', '#9333ea', '#e11d48', '#0891b2', '#ca8a04', '#4f46e5']
const colorKey = 'hexorait.patchCordColor'
export function useCordColor() {
  const [color, setColor] = useState(() => {
    try {
      const n = Number(localStorage.getItem(colorKey))
      return Number.isInteger(n) && n >= 0 && n < cordColors.length ? n : 0
    } catch { return 0 }
  })
  return [color, (n: number) => {
    setColor(n)
    try { localStorage.setItem(colorKey, String(n)) } catch { /* Optional preference */ }
  }] as const
}

export type Endpoint = { asset: Asset; panelId?: string; port: number }
export type Cable = {
  from: string; to: string; label: string; data: NetworkCable; mount?: string
  sourceLabel: string; targetLabel: string
}
export function portGroup(id: string, panel?: string | null) {
  return panel ? id + '/' + panel : id
}
export function portKey(end: Endpoint) {
  return portGroup(end.asset.id,end.panelId) + ':' + (end.port-1)
}

export function useWiring(assetId: string) {
  const { assets, reloadAssets, canWrite, canRead } = useApp()
  const [graph, setGraph] = useState<Wiring>()
  const [error,setError] = useState('')
  const [busy,setBusy] = useState(false)
  const [revision,setRevision] = useState(0)
  const refresh = useCallback(() => setRevision(n => n+1),[])
  useEffect(() => {
    let current = true
    assetsApi.wiring(assetId).then(value => { if (current) { setGraph(value); setError('') } })
      .catch(() => { if (current) setError(tr('Failed to load relations.')) })
    return () => { current = false }
  },[assetId,revision])

  const { cables,links,byId,mounted } = useMemo(() => {
    const byId = new Map(assets.filter(a=>canRead('assets',a.id)).map(a=>[a.id,a]))
    const mounted = new Map(graph?.mounts.map(m=>[m.targetId,m]))
    const organizers = new Map([...byId.values()].flatMap(r=>(r.panels ?? []).filter(p=>p.organizer)
      .map(p=>[p.id,r.name+' · U'+p.firstUnit+' · '+p.name] as const)))
    const cables: Cable[] = []
    const links = new Map<string,Cable>()
    function label(device: Asset, port: number, panelId?: string | null) {
      const panel = device.panels?.find(p=>p.id === panelId)
      const mount = mounted.get(device.id)
      const rack = mount && byId.get(mount.sourceId)
      const unit = panel?.firstUnit ?? mount?.firstUnit
      return [rack?.name,device.name,panel?.name,unit && 'U'+unit,tr('Port')+' '+port].filter(Boolean).join(' · ')
    }
    function add(data: NetworkCable, mount?: string) {
      const source = byId.get(data.sourceId), target = byId.get(data.switchId)
      if (!source || !target) return
      const from = portGroup(source.id,data.panelId)+':'+(data.sourcePort-1)
      const to = target.id+':'+(data.switchPort-1)
      const sourceLabel = label(source,data.sourcePort,data.panelId)
      const targetLabel = label(target,data.switchPort)
      const guide = data.organizerId && organizers.get(data.organizerId)
      const cable = {from,to,label:[sourceLabel,guide,targetLabel].filter(Boolean).join(' ↔ '),data,mount,sourceLabel,targetLabel}
      cables.push(cable)
      links.set(from,cable)
      links.set(to,cable)
    }
    for (const m of graph?.mounts ?? []) for (const c of m.patchCords ?? [])
      add({sourceId:m.sourceId,panelId:c.panelId,sourcePort:c.panelPort,switchId:m.targetId,switchPort:c.switchPort,color:c.color,organizerId:c.organizerId},m.id)
    for (const c of graph?.cables ?? []) add(c)
    return {cables, links, byId, mounted}
  },[assets,canRead,graph])

  async function save(operation: () => Promise<void>) {
    if (busy) return false
    setBusy(true); setError('')
    try {
      await operation()
      const [next] = await Promise.all([assetsApi.wiring(assetId),reloadAssets()])
      setGraph(next)
      return true
    } catch {
      setError(tr('Wiring failed'))
      return false
    } finally { setBusy(false) }
  }
  function canDisconnect(c: Cable) {
    return canWrite('assets',c.data.sourceId) && (!!c.mount || canWrite('assets',c.data.switchId))
  }
  function routeCable(c:Cable,rackId?:string,organizerId?:string) {
    return save(()=>assetsApi.routeCable(c.data,rackId,organizerId))
  }
  function disconnect(c: Cable) {
    const {sourceId,panelId,sourcePort,switchPort,color} = c.data
    return save(()=> c.mount && panelId ? assetsApi.patchCord(sourceId,c.mount,{panelId,panelPort:sourcePort,switchPort,color},true)
      : assetsApi.wire(c.data))
  }
  function connect(a: Endpoint,b: Endpoint,color: number) {
    const [source,target] = b.asset.type === 'Switch' ? [a,b] : [b,a]
    const mount = mounted.get(target.asset.id)
    if (source.panelId && mount?.sourceId === source.asset.id)
      return save(()=>assetsApi.patchCord(source.asset.id,mount.id,{panelId:source.panelId!,panelPort:source.port,switchPort:target.port,color},false))
    return save(()=>assetsApi.wire({sourceId:source.asset.id,panelId:source.panelId,sourcePort:source.port,
      switchId:target.asset.id,switchPort:target.port,color}))
  }
  function wired(id:string,panelId?:string) {
    const group=portGroup(id,panelId)
    return cables.flatMap(c=>portGroup(c.data.sourceId,c.data.panelId)===group ? [c.data.sourcePort] :
      c.data.switchId===group ? [c.data.switchPort] : [])
  }
  return {graph,cables,links,byId,mounted,refresh,connect,disconnect,routeCable,canDisconnect,wired,busy,error}
}
