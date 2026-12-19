import { useEffect, useRef, useState } from 'react'
import { AtSign, Bell, BellRing, ChevronRight, Clock3, X } from 'lucide-react'
import type { NavigateWorkspace, View } from '../App'
import { config } from '../../config'
import { http } from '../api/http'
import { useApp } from '../context/useApp'
import { tr } from '../i18n'
import { DiscussionDialog, type InboxItem } from './Discussion'

type LicenseAlert = { organizationId: string; organizationName: string; count: number }
type Inbox = { items: InboxItem[]; licenses: LicenseAlert[] }
const details = ['assets','inventory','incidents','tasks','licenses','warranty','contracts','plans','knowledge','contacts']

export default function NotificationBell({ home, userId, navigate }: {
  home: boolean; userId: string; navigate: NavigateWorkspace
}) {
  const { currentOrg, canRead, licenses, hiddenModules } = useApp()
  const [data, setData] = useState<Inbox>()
  const [failed, setFailed] = useState(false)
  const [open, show] = useState(false)
  const [reading, read] = useState<InboxItem>()
  const trigger = useRef<HTMLButtonElement>(null)
  const key = 'hexorait:inbox-hint:' + userId
  const [dismissed, dismiss] = useState(() => {
    try { return sessionStorage.getItem(key) } catch { return null }
  })
  const orgId = currentOrg?.isArchived ? undefined : currentOrg?.id
  const enabled = !!userId && (home || !!orgId) && config.appMode !== 'mock'
  useEffect(() => {
    if (!enabled) return
    let generation = 0
    const load = async () => {
      if (document.hidden) return
      const request = ++generation
      try {
        const response = home ? await http.get<Inbox>('/discussions/inbox')
          : { items: await http.get<InboxItem[]>('/discussions/' + orgId + '/inbox'), licenses: [] }
        if (generation === request) { setData(response); setFailed(false) }
      } catch {
        if (generation === request) { setFailed(true); setData(undefined) }
      }
    }
    void load()
    const timer = window.setInterval(load, 45000)
    window.addEventListener('mentions-read', load)
    window.addEventListener('focus', load)
    return () => {
      generation++
      clearInterval(timer)
      window.removeEventListener('focus', load)
      window.removeEventListener('mentions-read', load)
    }
  }, [enabled, home, orgId, open])

  const items = data?.items ?? []
  const expiring = !home && orgId && !hiddenModules.includes('licenses')
    ? licenses.filter(l => l.status === 'expiring' || l.status === 'expired').length : 0
  const alerts = home ? data?.licenses ?? [] : currentOrg && expiring
    ? [{ organizationId: currentOrg.id, organizationName: currentOrg.name, count: expiring }] : []
  const count = items.reduce((total, item) => total + item.notices.length, 0) + alerts.length
  const signature = alerts.map(a => a.organizationId + '/' + a.count).join(',')
  const latest = items[0]?.notices[0]?.createdAt ?? ''
  const [lastTime, lastAlerts] = dismissed?.split('|') ?? []
  const hint = home && count > 0 && !open && !reading &&
    (!dismissed || latest > (lastTime ?? '') || signature !== lastAlerts)

  function hideHint() {
    if (!home || !count) return
    const value = latest + '|' + signature
    dismiss(value)
    try { sessionStorage.setItem(key, value) } catch { /* only keep in memory */ }
  }
  function close() { show(false); trigger.current?.focus() }
  function toggle() { hideHint(); show(!open) }
  const link = reading && details.includes(reading.resource) &&
    (home || canRead(reading.resource, reading.recordId))
  return <div className="relative shrink-0" onKeyDown={event => {
    if (open && event.key === 'Escape') { event.preventDefault(); close() }
  }}>
    <button ref={trigger} type="button" aria-label={tr('Notifications')} aria-expanded={open} onClick={toggle}
      className="relative flex size-9 items-center justify-center rounded-lg text-ink-secondary hover:bg-navy-700 hover:text-ink-primary aria-expanded:bg-navy-700">
      <Bell size={18}/>
      {count > 0 && <span className="absolute -right-1 -top-1 min-w-4 rounded-full bg-blue-600 px-1 text-[10px] font-semibold leading-4 text-white tabular-nums">{count > 99 ? '99+' : count}</span>}
    </button>
    {hint && <div className="absolute right-0 top-full z-40 mt-2 hidden w-72 items-start gap-2 rounded-xl border border-blue-500/40 bg-navy-800 p-3 text-left shadow-xl lg:flex motion-safe:animate-[fadeSlideIn_180ms_ease-out]">
      <button type="button" onClick={toggle} className="flex flex-1 items-start gap-3 rounded-lg p-1 text-left hover:bg-navy-700">
        <BellRing size={18} className="mt-0.5 shrink-0 text-ink-link"/>
        <span className="text-sm font-semibold text-ink-primary">{tr('You have new notifications')}
          <span className="mt-1 flex items-center gap-1 text-xs font-medium text-ink-link">{tr('View notifications')} <ChevronRight size={14}/></span>
        </span>
      </button>
      <button type="button" aria-label={tr('Dismiss reminder')} onClick={hideHint} className="rounded-lg p-1.5 text-ink-muted hover:bg-navy-700"><X size={15}/></button>
    </div>}
    {open && <>
      <div className="fixed inset-0 z-40" onClick={close}/>
      <section aria-label={tr('Notifications')} className="fixed inset-x-3 top-16 z-50 max-h-[72dvh] overflow-y-auto overscroll-contain rounded-xl border border-edge-default bg-navy-750 text-left shadow-2xl lg:absolute lg:inset-x-auto lg:right-0 lg:top-11 lg:w-80 motion-safe:animate-[fadeSlideIn_180ms_ease-out]">
        <header className="sticky top-0 flex items-center justify-between border-b border-edge-subtle bg-navy-750 px-4 py-3">
          <div className="min-w-0">
            <h2 className="text-sm font-semibold text-ink-primary">{tr('Notifications')} · {count}</h2>
            <p className="truncate text-xs text-ink-muted">{home ? tr('All organizations') : currentOrg?.name}</p>
          </div>
          <button type="button" aria-label={tr('Close')} onClick={close} className="rounded-lg p-2 text-ink-muted hover:bg-navy-700"><X size={16}/></button>
        </header>
        {items.map(item => <button type="button" key={item.organizationId + item.resource + item.recordId}
          className="flex w-full items-start gap-3 border-b border-edge-subtle px-4 py-3 text-left text-xs hover:bg-navy-700"
          onClick={() => { read(item); close() }}>
          <AtSign size={16} className="mt-1 shrink-0 text-ink-link"/>
          <span className="min-w-0 flex-1 wrap-anywhere">
            {home && <span className="mb-1 block font-medium text-ink-link">{item.organizationName}</span>}
            <strong className="block text-ink-primary">{item.name}</strong>
            <span className="my-1 block text-ink-secondary">{item.notices[0]?.actor} · {tr('Mentioned you')}</span>
            <time className="text-ink-muted">{new Date(item.notices[0]!.createdAt).toLocaleString()}</time>
          </span>
          <span className="rounded-full bg-blue-500/10 px-2 py-1 text-ink-link tabular-nums">{item.notices.length}</span>
        </button>)}
        {alerts.map(alert => <button type="button" key={alert.organizationId} className="flex w-full items-center gap-3 border-b border-edge-subtle px-4 py-3 text-left text-xs hover:bg-navy-700"
          onClick={() => { close(); navigate('licenses', undefined, { organizationId: alert.organizationId }) }}>
          <Clock3 size={16} className="shrink-0 text-orange-400"/>
          <span className="min-w-0 wrap-anywhere text-ink-primary">
            {home && <strong className="mb-1 block text-ink-link">{alert.organizationName}</strong>}
            {tr('Expiring or expired licenses')} · {alert.count}
          </span>
        </button>)}
        {(failed || !count) && <p role="status" className="p-5 text-center text-xs text-ink-muted">{tr(failed ? 'Operation failed' : enabled && !data ? 'Loading...' : 'No notifications')}</p>}
      </section>
    </>}
    {reading && <DiscussionDialog item={reading} inbox={reading} close={() => read(undefined)}
      openRecord={link ? () => {
        read(undefined)
        navigate(reading.resource === 'assets' ? 'asset-detail' : reading.resource as View, reading.recordId, { organizationId: reading.organizationId })
      } : undefined}/>}
  </div>
}
