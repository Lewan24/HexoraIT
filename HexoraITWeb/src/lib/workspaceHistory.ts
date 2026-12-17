import { useSyncExternalStore } from 'react'

export const workspaceViews = [
  'home', 'audit-studio', 'audits', 'organization-documentation', 'organization-customization', 'dashboard',
  'assets', 'stocktake', 'inventory', 'asset-detail', 'passwords', 'files', 'networks', 'licenses', 'contacts', 'contracts', 'operations',
  'plans', 'incidents', 'knowledge', 'tasks', 'settings', 'groups', 'warranty', 'diagram', 'adminpanel',
  'private-notes', 'reports', 'help',
] as const

export type View = typeof workspaceViews[number]

const locationChanged = 'hexorait-location-changed'
const snapshot = () => window.location.href

function subscribe(callback: () => void) {
  window.addEventListener('popstate', callback)
  window.addEventListener(locationChanged, callback)
  return () => {
    window.removeEventListener('popstate', callback)
    window.removeEventListener(locationChanged, callback)
  }
}

export function useWorkspaceLocation() {
  return new URL(useSyncExternalStore(subscribe, snapshot))
}

export function readWorkspaceView(url: URL, auditPath: string, fallback: View): View {
  if (url.pathname === auditPath || url.pathname === auditPath + '/') return 'audit-studio'
  const requested = url.searchParams.get('view')
  if (requested === 'audit-history') return 'audits'
  const view = workspaceViews.find(candidate => candidate === requested)
  return view && view !== 'audit-studio' ? view : fallback
}

export function changeWorkspaceLocation(url: URL, options: { replace?: boolean; state?: object | null } = {}) {
  if (url.href === window.location.href) return
  if (options.replace) window.history.replaceState(options.state ?? null, '', url)
  else window.history.pushState(options.state ?? null, '', url)
  window.dispatchEvent(new Event(locationChanged))
}

export function updateWorkspaceParams(params: Record<string, string | null | undefined>, options?: { replace?: boolean }) {
  const url = new URL(window.location.href)
  for (const [key, value] of Object.entries(params)) {
    if (value) url.searchParams.set(key, value)
    else url.searchParams.delete(key)
  }
  changeWorkspaceLocation(url, options)
}

export function useWorkspaceParam(name: string) {
  const value = useWorkspaceLocation().searchParams.get(name)
  return [value, (next?: string | null) => updateWorkspaceParams({ [name]: next })] as const
}

// Explicit Close returns to the previous entry when this component opened the panel.
// A directly shared panel URL closes in place.
export function openWorkspacePanel(name: string, id: string) {
  const url = new URL(window.location.href)
  const startsAtList = !url.searchParams.has(name)
  url.searchParams.set(name, id)
  changeWorkspaceLocation(url, { state: startsAtList ? { workspacePanel: name } : null })
}

export function closeWorkspacePanel(name: string) {
  if (window.history.state?.workspacePanel === name) window.history.back()
  else updateWorkspaceParams({ [name]: null }, { replace: true })
}

export function useWorkspaceCreate() {
  const [create] = useWorkspaceParam('create')
  return {
    createOpen: create === '1',
    openCreate: () => openWorkspacePanel('create', '1'),
    closeCreate: () => closeWorkspacePanel('create'),
  }
}

export function useWorkspaceRecord() {
  const [selectedId] = useWorkspaceParam('record')
  return {
    selectedId,
    mobileDetailOpen: selectedId !== null,
    openRecord: (id: string) => openWorkspacePanel('record', id),
    closeRecord: () => closeWorkspacePanel('record'),
    removeRecord: (id: string) => {
      if (new URL(window.location.href).searchParams.get('record') === id)
        updateWorkspaceParams({ record: null }, { replace: true })
    },
  }
}
