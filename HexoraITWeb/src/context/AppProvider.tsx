import { tr, useLocale } from '../i18n'
import { useState, useEffect, useCallback, useRef, useMemo, type ReactNode } from 'react'
import { AppContext } from './useApp'
import { useAuth } from './useAuth'
import type {
  CreateOrganizationInput, OrganizationInput, Asset, PasswordEntry, Subnet, IPEntry, IpReservationTarget, License, Contact, Contract,
  Plan, Incident, KnowledgeArticle, Task, Group, WarrantyItem,
  Toast,
  OrgMembership,
  OrgRole,
  Project,
} from '../api/types'
import {
  organizationsApi, inventoryApi, assetsApi, passwordsApi, subnetsApi, licensesApi,
  contactsApi, contractsApi, plansApi, incidentsApi, knowledgeApi,
  tasksApi, groupsApi, warrantyApi,
  projectsApi,
} from '../api/resources'
import { ApiError } from '../api/http'
import { v7 as uuidv7 } from 'uuid';
import { rolesApi } from '../api/roles'
import { orderRecords, type RecordOrderEvent } from '../lib/recordOrder'
import { hasPermission } from '../lib/permissions'
import type { PasswordImportEntry } from '../lib/passwordImport'
import type { OrganizationAccess } from '../api/types'

function emptyOrgState() {
  return {
    assets: [] as Asset[], passwords: [] as PasswordEntry[], subnets: [] as Subnet[],
    licenses: [] as License[], contacts: [] as Contact[], contracts: [] as Contract[],
    inventory: [] as import('../api/types').InventoryEntry[],
    plans: [] as Plan[], incidents: [] as Incident[], knowledgeArticles: [] as KnowledgeArticle[],
    tasks: [] as Task[], projects: [] as Project[], groups: [] as Group[], warrantyItems: [] as WarrantyItem[],
  }
}

const EMPTY_MODULES: string[] = []
const CURRENT_ORG_KEY = 'current_org_id'

function readCurrentOrganization(): string {
  try { return localStorage.getItem(CURRENT_ORG_KEY) ?? '' } catch { return '' }
}

function storeCurrentOrganization(id: string) {
  try {
    if (id) localStorage.setItem(CURRENT_ORG_KEY, id)
    else localStorage.removeItem(CURRENT_ORG_KEY)
  } catch { /* Storage may be disabled. */ }
}

export function AppProvider({ children, loadOrganizationData = true }: { children: ReactNode; loadOrganizationData?: boolean }) {
  useLocale()
  const { isAuthenticated } = useAuth()

  const orgRequestVersion = useRef({ version: 0 })
  const [orgsLoading, setOrgsLoading] = useState(true)
  const [orgsError, setOrgsError] = useState('')
  const [orgs, setOrgs] = useState<OrgMembership[]>([])
  const [currentOrgId, setCurrentOrgId] = useState<string>(readCurrentOrganization)
  const currentOrgRef = useRef(currentOrgId)
  useEffect(() => { currentOrgRef.current = currentOrgId }, [currentOrgId])
  const [data, setData] = useState(emptyOrgState())
  const [toasts, setToasts] = useState<Toast[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const { user } = useAuth()
  const [customization, setCustomization] = useState<{ orgId: string; hiddenModules: string[] }>()
  const hiddenModules = customization?.orgId === currentOrgId ? customization.hiddenModules : EMPTY_MODULES
  const [accessState, setAccessState] = useState<{ orgId: string; access: OrganizationAccess }>()
  const [loadedAccess, setLoadedAccess] = useState<OrganizationAccess>()
  const [accessError, setAccessError] = useState('')
  const [failedResources, setFailedResources] = useState<string[]>([])
  const access = accessState?.orgId === currentOrgId ? accessState.access : undefined
  const currentOrgArchived = orgs.find(org => org.id === currentOrgId)?.isArchived ?? false
  const canRead = (resource: string, id?: string) => !currentOrgArchived && !hiddenModules.includes(resource) && hasPermission(access, resource, false, id)
  const canWrite = (resource: string, id?: string) => !currentOrgArchived && !hiddenModules.includes(resource) && hasPermission(access, resource, true, id)

  const toast = useCallback((message: string, type: Toast['type'] = 'success') => {
    if (!message) return
    const id = uuidv7()
    setToasts(t => [...t, { id, message, type }])
    setTimeout(() => setToasts(t => t.filter(x => x.id !== id)), 3200)
  }, [])
  const dismissToast = useCallback((id: string) => setToasts(t => t.filter(x => x.id !== id)), [])

  const guarded = useCallback(async <T,>(fn: () => Promise<T>, failMessage: string): Promise<T> => {
    try {
      return await fn()
    } catch (err) {
      const message = err instanceof ApiError ? (['Asset is still in use.', 'Reservation or asset changed. Run synchronization again.'].includes(err.message) ? tr(err.message) : err.message) : tr(failMessage)
      toast(message, 'error')
      throw err
    }
  }, [toast])

  const refreshOrgs = useCallback(async () => {
    if (!isAuthenticated) return
    const requestVersion = ++orgRequestVersion.current.version
    try {
      const full = await organizationsApi.getAll()
      if (requestVersion !== orgRequestVersion.current.version) return
      setOrgs(previous => JSON.stringify(previous) === JSON.stringify(full) ? previous : full)
      setOrgsError('')
      setCurrentOrgId(previous => {
        // Keep an archived selection until navigation returns to the organization hub.
        const next = full.some(org => org.id === previous) ? previous : (full.find(org => !org.isArchived)?.id ?? '')
        storeCurrentOrganization(next)
        return next
      })
    } catch (error) {
      if (requestVersion !== orgRequestVersion.current.version) return
      setOrgsError(error instanceof Error ? error.message : tr('Failed to load organizations'))
    } finally { if (requestVersion === orgRequestVersion.current.version) setOrgsLoading(false) }
  }, [isAuthenticated])

  useEffect(() => {
    if (!isAuthenticated) {
      queueMicrotask(() => { setOrgs([]); setCurrentOrgId(''); setData(emptyOrgState()); setIsLoading(false); setOrgsLoading(false) })
      return
    }
    let active = true
    const requests = orgRequestVersion.current
    queueMicrotask(() => { if (active) void refreshOrgs() })
    const refresh = () => { void refreshOrgs() }
    const timer = window.setInterval(refresh, 30000)
    window.addEventListener('focus', refresh)
    window.addEventListener('organization-list-changed', refresh)
    return () => {
      window.clearInterval(timer)
      window.removeEventListener('focus', refresh)
      window.removeEventListener('organization-list-changed', refresh)
      active = false
      requests.version++
    }
  }, [isAuthenticated, refreshOrgs])

  useEffect(() => {
    if (!isAuthenticated || !currentOrgId) return
    let cancelled = false
    const refresh = async () => {
      try {
        const next = await rolesApi.access(currentOrgId)
        const preferences = { hiddenModules: next.hiddenModules ?? [] }
        if (!cancelled) {
          setCustomization(previous => previous?.orgId === currentOrgId && JSON.stringify(previous.hiddenModules) === JSON.stringify(preferences.hiddenModules) ? previous : { orgId: currentOrgId, ...preferences })
          setAccessError('')
          setAccessState(previous =>
            previous?.orgId === currentOrgId && JSON.stringify(previous.access) === JSON.stringify(next)
              ? previous : { orgId: currentOrgId, access: next })
        }
      } catch {
        if (!cancelled) {
          setAccessState(undefined)
          setAccessError(tr('Organization access is unavailable. Check your connection or contact an organization administrator.'))
          setData(emptyOrgState())
        }
      }
    }
    void refresh()
    const timer = window.setInterval(refresh, 30000)
    window.addEventListener('focus', refresh)
    window.addEventListener('organization-access-changed', refresh)
    return () => {
      cancelled = true
      window.clearInterval(timer)
      window.removeEventListener('focus', refresh)
      window.removeEventListener('organization-access-changed', refresh)
    }
  }, [currentOrgId, isAuthenticated])

  useEffect(() => {
    let cancelled = false
    if (!loadOrganizationData || !currentOrgId || !access || !isAuthenticated || currentOrgArchived) {
      queueMicrotask(() => { setData(emptyOrgState()); setLoadedAccess(undefined); setIsLoading(false) })
      return
    }

    queueMicrotask(() => {
      setData(emptyOrgState())
      setIsLoading(true)
    })

    const failures: string[] = []
    const load = async <T,>(resource: string, fetch: () => Promise<T[]>): Promise<T[]> => {
      if (hiddenModules.includes(resource) || !hasPermission(access, resource)) return []
      try {
        return await fetch()
      } catch {
        failures.push(resource)
        return []
      }
    }

    Promise.all([
      load('assets', () => assetsApi.getAll(currentOrgId)),
      load('passwords', () => passwordsApi.getAll(currentOrgId)),
      load('networks', () => subnetsApi.getAll(currentOrgId)),
      load('licenses', () => licensesApi.getAll(currentOrgId)),
      load('contacts', () => contactsApi.getAll(currentOrgId)),
      load('contracts', () => contractsApi.getAll(currentOrgId)),
      load('plans', () => plansApi.getAll(currentOrgId)),
      load('incidents', () => incidentsApi.getAll(currentOrgId)),
      load('inventory', () => inventoryApi.list(currentOrgId)),
      load('knowledge', () => knowledgeApi.getAll(currentOrgId)),
      load('tasks', () => tasksApi.getAll(currentOrgId)),
      load('projects', () => projectsApi.getAll(currentOrgId)),
      load('groups', () => groupsApi.getAll(currentOrgId)),
      load('warranty', () => warrantyApi.getAll(currentOrgId)),
    ]).then(([
      assets, passwords, subnets, licenses, contacts, contracts,
      plans, incidents, inventory, knowledgeArticles, tasks, projects, groups, warrantyItems,
    ]) => {
      if (cancelled) return
      setLoadedAccess(access)
      setData({
        assets, passwords, subnets, licenses, contacts, contracts,
        plans, incidents, inventory, knowledgeArticles, tasks, projects, groups, warrantyItems,
      })
      setFailedResources(failures)
      if (failures.length) {
        toast(tr("Failed to load organization data"), 'error')
      }
    }).finally(() => { if (!cancelled) setIsLoading(false) })
    return () => { cancelled = true }
  }, [currentOrgId, access, isAuthenticated, currentOrgArchived, hiddenModules, loadOrganizationData, toast])

  const currentOrg = orgs.find(o => o.id === currentOrgId)

  const switchOrg = useCallback((id: string) => {
    if (id === currentOrgId || orgs.some(org => org.id === id && org.isArchived)) return
    setData(emptyOrgState())
    setAccessState(undefined)
    setAccessError('')
    storeCurrentOrganization(id)
    setCurrentOrgId(id)
  }, [orgs, currentOrgId])

  const addOrg = useCallback(async (o: CreateOrganizationInput) => {
    const created = await guarded(() => organizationsApi.create(o), 'Failed to create organization')
    orgRequestVersion.current.version++
    const membership: OrgMembership = { ...created, role: 'Owner' }
    setOrgs(prev => [...prev, membership])
    window.dispatchEvent(new Event('organization-list-changed'))
    toast(tr("Organization \"{{value1}}\" created", { value1: o.name }))
    return membership
  }, [guarded, toast])

  const updateOrg = useCallback(async (id: string, o: OrganizationInput) => {
    await guarded(() => organizationsApi.update(id, o), 'Failed to update organization')
    orgRequestVersion.current.version++
    setOrgs(prev => prev.map(x => x.id === id ? { ...x, ...o } : x))
    window.dispatchEvent(new Event('organization-list-changed'))
    toast(tr("Organization \"{{value1}}\" updated", { value1: o.name }))
  }, [guarded, toast])

  const inviteMember = useCallback(async (orgId: string, email: string, role: OrgRole) => {
    return guarded(() => organizationsApi.inviteMember(orgId, email, role), 'Failed to add member')
  }, [guarded])

  const removeMember = useCallback(async (orgId: string, userId: string) => {
    await guarded(() => organizationsApi.removeMember(orgId, userId), 'Failed to remove member')
    if (userId === user?.id) {
      orgRequestVersion.current.version++
      setOrgs(prev => prev.filter(o => o.id !== orgId))
      window.dispatchEvent(new Event('organization-list-changed'))
      if (currentOrgId === orgId) {
        const next = orgs.find(o => o.id !== orgId && !o.isArchived)
        switchOrg(next?.id ?? '')
      }
    }
  }, [guarded, user, currentOrgId, orgs, switchOrg])

  const deleteOrg = useCallback(async (orgId: string) => {
    await guarded(() => organizationsApi.softDelete(orgId), 'Failed to delete organization')
    orgRequestVersion.current.version++
    setOrgs(prev => prev.filter(o => o.id !== orgId))
    window.dispatchEvent(new Event('organization-list-changed'))
    if (currentOrgId === orgId) {
      const next = orgs.find(o => o.id !== orgId && !o.isArchived)
      switchOrg(next?.id ?? '')
    }
    toast(tr("Organization deleted"), 'info')
  }, [guarded, currentOrgId, orgs, switchOrg, toast])

  const restoreOrg = useCallback(async (orgId: string) => {
    await guarded(() => organizationsApi.restore(orgId), 'Failed to restore organization')
    const full = await organizationsApi.getAll()
    setOrgs(full)
    toast(tr("Organization restored"))
  }, [guarded, toast])

  const setOrgArchived = useCallback(async (id: string, archived: boolean) => {
    await guarded(() => archived ? organizationsApi.archive(id) : organizationsApi.unarchive(id),
      archived ? 'Failed to archive organization' : 'Failed to reactivate organization')
    const updated = await organizationsApi.getById(id)
    orgRequestVersion.current.version++
    setOrgs(previous => previous.map(org => org.id === id ? { ...org, ...updated } : org))
    window.dispatchEvent(new Event('organization-list-changed'))
    toast(tr(archived ? 'Organization archived' : 'Organization reactivated'))
  }, [guarded, toast])

  const syncNetworkAssets = useCallback(async (confirmations?: string[]) => {
    const result = await guarded(() => subnetsApi.syncAssets(currentOrgId, confirmations), 'Failed to synchronize network assets')
    const subnets = await guarded(() => subnetsApi.getAll(currentOrgId), 'Failed to load networks')
    if (currentOrgRef.current === currentOrgId) setData(previous => ({ ...previous, subnets }))
    return result
  }, [currentOrgId, guarded])

  useEffect(() => {
    const update = (event: Event) => {
      const detail = (event as CustomEvent<RecordOrderEvent>).detail
      if (!detail || detail.organizationId !== currentOrgId) return
      const indices = new Map(detail.changes.map(change => [change.id, change.sortIndex]))
      const keys: Record<string, keyof ReturnType<typeof emptyOrgState>> = {
        assets: 'assets', inventory: 'inventory', passwords: 'passwords', networks: 'subnets', licenses: 'licenses', contacts: 'contacts', contracts: 'contracts',
        plans: 'plans', incidents: 'incidents', knowledge: 'knowledgeArticles', tasks: 'tasks', projects: 'projects', groups: 'groups', warranty: 'warrantyItems',
      }
      if (detail.resource === 'ip-entries') setData(previous => ({ ...previous, subnets: previous.subnets.map(subnet => ({ ...subnet, ips: subnet.ips.map(entry => indices.has(entry.id) ? { ...entry, sortIndex: indices.get(entry.id)! } : entry) })) }))
      else {
        const key = keys[detail.resource]
        if (key) setData(previous => ({ ...previous, [key]: previous[key].map(entry => indices.has(entry.id) ? { ...entry, sortIndex: indices.get(entry.id)! } : entry) }))
      }
    }
    window.addEventListener('organization-record-order-changed', update)
    return () => window.removeEventListener('organization-record-order-changed', update)
  }, [currentOrgId])

  // ── Assets ──
  const addAsset = useCallback(async (a: Omit<Asset, 'id' | 'updatedAt'>) => {
    const created = await guarded(() => assetsApi.create(currentOrgId, a), 'Failed to create asset')
    setData(d => ({ ...d, assets: [created, ...d.assets] }))
    toast(tr("Asset \"{{value1}}\" created", { value1: a.name }))
  }, [currentOrgId, guarded, toast])

  const reloadAssets = async () => {
    const assets = await assetsApi.getAll(currentOrgId)
    if (currentOrgRef.current === currentOrgId) setData(d => ({ ...d, assets }))
  }

  const moveAssets = async (ids: string[], target: string | null) => {
    await assetsApi.move(currentOrgId, ids, target)
    const [assets, articles] = await Promise.all([
      assetsApi.getAll(currentOrgId),
      data.knowledgeArticles.some(a => a.assetIds?.some(id => ids.includes(id)))
        ? knowledgeApi.getAll(currentOrgId).catch(() => null) : null,
    ])
    if (currentOrgRef.current === currentOrgId)
      setData(d => ({ ...d, assets, knowledgeArticles: articles ?? d.knowledgeArticles }))
  }

  const updateAsset = useCallback(async (a: Asset) => {
    await guarded(() => assetsApi.update(a.id, a), 'Failed to update asset')
    if (data.knowledgeArticles.some(article => article.assetIds?.includes(a.id))) {
      const articles = await knowledgeApi.getAll(currentOrgId).catch(() => null)
      if (currentOrgRef.current !== currentOrgId) return
      if (articles) setData(d => ({ ...d, knowledgeArticles: articles }))
    }
    setData(d => ({ ...d, assets: d.assets.map(x => x.id === a.id ? { ...x, ...a, updatedAt: new Date().toISOString() } : x) }))
    toast(tr("Asset \"{{value1}}\" updated", { value1: a.name }))
  }, [guarded, toast, currentOrgId, data.knowledgeArticles])

  const deleteAsset = useCallback(async (id: string) => {
    const name = data.assets.find(a => a.id === id)?.name
    await guarded(() => assetsApi.delete(id), 'Failed to delete asset')
    setData(d => ({ ...d, assets: d.assets.filter(a => a.id !== id) }))
    toast(tr("Asset \"{{value1}}\" deleted", { value1: name }), 'info')
  }, [data.assets, guarded, toast])

  const toggleStarAsset = useCallback(async (id: string) => {
    const { starred } = await guarded(() => assetsApi.toggleStar(id), 'Failed to update asset')
    setData(d => ({ ...d, assets: d.assets.map(a => a.id === id ? { ...a, starred } : a) }))
  }, [guarded])

  // ── Passwords ──
  const addPassword = useCallback(async (p: Omit<PasswordEntry, 'id' | 'updatedAt' | 'strength'> & { password: string }) => {
    const created = await guarded(() => passwordsApi.create(currentOrgId, p), 'Failed to save password')
    if (currentOrgRef.current !== currentOrgId) return
    setData(d => ({ ...d, passwords: [created, ...d.passwords] }))
    toast(tr("Password \"{{value1}}\" saved", { value1: p.name }))
  }, [currentOrgId, guarded, toast])

  const reloadPasswords = useCallback(async () => {
    const passwords = await passwordsApi.getAll(currentOrgId)
    if (currentOrgRef.current === currentOrgId) setData(d => ({ ...d, passwords }))
    return passwords
  }, [currentOrgId])

  const importPasswords = useCallback(async (entries: PasswordImportEntry[]) => {
    const saved = await passwordsApi.import(currentOrgId, entries)
    if (currentOrgRef.current !== currentOrgId) return
    const ids = new Set(saved.map(entry => entry.id))
    setData(d => ({ ...d, passwords: [...saved, ...d.passwords.filter(entry => !ids.has(entry.id))] }))
    toast(tr('Passwords imported: {{count}}', { count: saved.length }))
  }, [currentOrgId, toast])

  const updatePassword = useCallback(async ({ password, ...entry }: PasswordEntry & { password?: string }) => {
    await guarded(() => passwordsApi.update(entry.id, { ...entry, password, setFolder: true }), 'Failed to update password')
    if (currentOrgRef.current !== currentOrgId) return
    setData(d => ({ ...d, passwords: d.passwords.map(x => x.id === entry.id ? { ...x, ...entry } : x) }))
    try { await reloadPasswords() } catch { toast(tr('Failed to reload passwords'), 'error') }
    toast(tr("Password \"{{value1}}\" updated", { value1: entry.name }))
  }, [currentOrgId, guarded, reloadPasswords, toast])

  const deletePassword = useCallback(async (id: string) => {
    const name = data.passwords.find(p => p.id === id)?.name
    await guarded(() => passwordsApi.delete(id), 'Failed to delete password')
    if (currentOrgRef.current !== currentOrgId) return
    setData(d => ({ ...d, passwords: d.passwords.filter(p => p.id !== id) }))
    toast(tr('Password “{{name}}” moved to trash', { name }), 'info')
  }, [currentOrgId, data.passwords, guarded, toast])

  const toggleStarPassword = useCallback(async (id: string) => {
    const { starred } = await guarded(() => passwordsApi.toggleStar(id), 'Failed to update password')
    setData(d => ({ ...d, passwords: d.passwords.map(p => p.id === id ? { ...p, starred } : p) }))
  }, [guarded])

  const revealPassword = useCallback(async (id: string) => {
    return guarded(() => passwordsApi.reveal(id), 'Failed to reveal password')
  }, [guarded])

  // ── Subnets / IPs ──
  const addSubnet = useCallback(async (s: Omit<Subnet, 'id' | 'ips'>) => {
    const created = await guarded(() => subnetsApi.create(currentOrgId, s), 'Failed to add subnet')
    setData(d => ({ ...d, subnets: [created, ...d.subnets] }))
    toast(tr("Subnet \"{{value1}}\" added", { value1: s.name }))
  }, [currentOrgId, guarded, toast])

  const updateSubnet = useCallback(async (s: Subnet) => {
    await guarded(() => subnetsApi.update(s.id, s), 'Failed to update subnet')
    setData(d => ({ ...d, subnets: d.subnets.map(x => x.id === s.id ? s : x) }))
    toast(tr("Subnet \"{{value1}}\" updated", { value1: s.name }))
  }, [guarded, toast])

  const deleteSubnet = useCallback(async (id: string) => {
    const name = data.subnets.find(s => s.id === id)?.name
    await guarded(() => subnetsApi.delete(id), 'Failed to delete subnet')
    setData(d => ({ ...d, subnets: d.subnets.filter(s => s.id !== id) }))
    toast(tr("Subnet \"{{value1}}\" deleted", { value1: name }), 'info')
  }, [data.subnets, guarded, toast])

  const addIPEntry = useCallback(async (subnetId: string, e: Omit<IPEntry, 'id'>) => {
    const created = await guarded(() => subnetsApi.addIp(subnetId, e), 'Failed to add IP entry')
    setData(d => ({ ...d, subnets: d.subnets.map(s => s.id === subnetId ? { ...s, ips: [...s.ips, created] } : s) }))
    toast(tr("IP {{value1}} added", { value1: e.ip }))
  }, [guarded, toast])

  const reserveIPEntries = useCallback(async (subnetId: string, targets: IpReservationTarget[], description: string) => {
    const entries = await guarded(() => subnetsApi.reserveIps(subnetId, targets, description), 'Failed to reserve IP addresses')
    const reserved = new Map(entries.map(entry => [entry.id, entry]))
    setData(data => ({ ...data, subnets: data.subnets.map(subnet => {
      if (subnet.id !== subnetId) return subnet
      const currentIds = new Set(subnet.ips.map(entry => entry.id))
      return { ...subnet, ips: [
        ...subnet.ips.map(entry => reserved.get(entry.id) ?? entry),
        ...entries.filter(entry => !currentIds.has(entry.id)),
      ] }
    }) }))
    toast(tr('Reserved IP addresses: {{count}}', { count: entries.length }))
  }, [guarded, toast])

  const updateIPEntry = useCallback(async (subnetId: string, e: IPEntry) => {
    await guarded(() => subnetsApi.updateIp(subnetId, e), 'Failed to update IP entry')
    setData(d => ({ ...d, subnets: d.subnets.map(s => s.id === subnetId ? { ...s, ips: s.ips.map(ip => ip.id === e.id ? e : ip) } : s) }))
  }, [guarded])

  const deleteIPEntry = useCallback(async (subnetId: string, entryId: string) => {
    await guarded(() => subnetsApi.deleteIp(subnetId, entryId), 'Failed to delete IP entry')
    setData(d => ({ ...d, subnets: d.subnets.map(s => s.id === subnetId ? { ...s, ips: s.ips.filter(ip => ip.id !== entryId) } : s) }))
    toast(tr("IP entry deleted"), 'info')
  }, [guarded, toast])

  // ── Licenses ──
  const addLicense = useCallback(async (l: Omit<License, 'id' | 'status'>) => {
    const created = await guarded(() => licensesApi.create(currentOrgId, l), 'Failed to add license')
    setData(d => ({ ...d, licenses: [created, ...d.licenses] }))
    toast(tr("License \"{{value1}}\" added", { value1: l.name }))
  }, [currentOrgId, guarded, toast])

  const updateLicense = useCallback(async (l: License) => {
    await guarded(() => licensesApi.update(l.id, l), 'Failed to update license')
    setData(d => ({ ...d, licenses: d.licenses.map(x => x.id === l.id ? l : x) }))
    toast(tr("License \"{{value1}}\" updated", { value1: l.name }))
  }, [guarded, toast])

  const deleteLicense = useCallback(async (id: string) => {
    const name = data.licenses.find(l => l.id === id)?.name
    await guarded(() => licensesApi.delete(id), 'Failed to delete license')
    setData(d => ({ ...d, licenses: d.licenses.filter(l => l.id !== id) }))
    toast(tr("License \"{{value1}}\" deleted", { value1: name }), 'info')
  }, [data.licenses, guarded, toast])

  const toggleStarLicense = useCallback(async (id: string) => {
    const { starred } = await guarded(() => licensesApi.toggleStar(id), 'Failed to update license')
    setData(d => ({ ...d, licenses: d.licenses.map(l => l.id === id ? { ...l, starred } : l) }))
  }, [guarded])

  // ── Contacts ──
  const addContact = useCallback(async (c: Omit<Contact, 'id'>) => {
    const created = await guarded(() => contactsApi.create(currentOrgId, c), 'Failed to add contact')
    setData(d => ({ ...d, contacts: [created, ...d.contacts] }))
    toast(tr("Contact \"{{value1}}\" added", { value1: c.name }))
  }, [currentOrgId, guarded, toast])

  const updateContact = useCallback(async (c: Contact) => {
    await guarded(() => contactsApi.update(c.id, c), 'Failed to update contact')
    setData(d => ({ ...d, contacts: d.contacts.map(x => x.id === c.id ? c : x) }))
    toast(tr("Contact \"{{value1}}\" updated", { value1: c.name }))
  }, [guarded, toast])

  const deleteContact = useCallback(async (id: string) => {
    const name = data.contacts.find(c => c.id === id)?.name
    await guarded(() => contactsApi.delete(id), 'Failed to delete contact')
    setData(d => ({ ...d, contacts: d.contacts.filter(c => c.id !== id) }))
    toast(tr("Contact \"{{value1}}\" deleted", { value1: name }), 'info')
  }, [data.contacts, guarded, toast])

  const toggleStarContact = useCallback(async (id: string) => {
    const { starred } = await guarded(() => contactsApi.toggleStar(id), 'Failed to update contact')
    setData(d => ({ ...d, contacts: d.contacts.map(c => c.id === id ? { ...c, starred } : c) }))
  }, [guarded])

  // ── Contracts ──
  const reloadContracts = useCallback(async () => {
    const contracts = await guarded(() => contractsApi.getAll(currentOrgId), 'Failed to reload contracts data')
    setData(d => ({ ...d, contracts: contracts}))
    toast(tr("Contracts loaded"), 'info')
  }, [guarded, toast, currentOrgId])

  const addContract = useCallback(async (c: Omit<Contract, 'id' | 'status'>) => {
    const created = await guarded(() => contractsApi.create(currentOrgId, c), 'Failed to add contract')
    setData(d => ({ ...d, contracts: [created, ...d.contracts] }))
    toast(tr("Contract \"{{value1}}\" added", { value1: c.name }))
    return created
  }, [currentOrgId, guarded, toast])

  const uploadContractDocument = useCallback(async (id: string, file: File) => {
    const updated = await guarded(() => contractsApi.uploadDocument(id, file), 'Failed to upload document')
    setData(d => ({ ...d, contracts: d.contracts.map(c => c.id === id ? updated : c) }))
    return updated
  }, [guarded])

  const updateContract = useCallback(async (c: Contract) => {
    await guarded(() => contractsApi.update(c.id, c), 'Failed to update contract')
    const updated = await guarded(() => contractsApi.get(c.id), 'Failed to reload contracts data')
    if (currentOrgRef.current === currentOrgId)
      setData(d => ({ ...d, contracts: d.contracts.map(x => x.id === c.id ? updated : x) }))
    toast(tr("Contract \"{{value1}}\" updated", { value1: c.name }))
    return updated
  }, [guarded, toast, currentOrgId])

  const deleteContract = useCallback(async (id: string) => {
    const name = data.contracts.find(c => c.id === id)?.name
    await guarded(() => contractsApi.delete(id), 'Failed to delete contract')
    setData(d => ({ ...d, contracts: d.contracts.filter(c => c.id !== id) }))
    toast(tr("Contract \"{{value1}}\" deleted", { value1: name }), 'info')
  }, [data.contracts, guarded, toast])

  const toggleStarContract = useCallback(async (id: string) => {
    const { starred } = await guarded(() => contractsApi.toggleStar(id), 'Failed to update contract')
    setData(d => ({ ...d, contracts: d.contracts.map(c => c.id === id ? { ...c, starred } : c) }))
  }, [guarded])

  // ── Plans ──
  const addPlan = useCallback(async (p: Omit<Plan, 'id' | 'createdAt'>) => {
    const created = await guarded(() => plansApi.create(currentOrgId, p), 'Failed to add plan')
    setData(d => ({ ...d, plans: [created, ...d.plans] }))
    toast(tr("Plan \"{{value1}}\" added", { value1: p.title }))
  }, [currentOrgId, guarded, toast])

  const updatePlan = useCallback(async (p: Plan) => {
    await guarded(() => plansApi.update(p.id, p), 'Failed to update plan')
    setData(d => ({ ...d, plans: d.plans.map(x => x.id === p.id ? p : x) }))
    toast(tr("Plan \"{{value1}}\" updated", { value1: p.title }))
  }, [guarded, toast])

  const deletePlan = useCallback(async (id: string) => {
    const title = data.plans.find(p => p.id === id)?.title
    await guarded(() => plansApi.delete(id), 'Failed to delete plan')
    setData(d => ({ ...d, plans: d.plans.filter(p => p.id !== id) }))
    toast(tr("Plan \"{{value1}}\" deleted", { value1: title }), 'info')
  }, [data.plans, guarded, toast])

  // ── Incidents ──
  const addIncident = useCallback(async (i: Omit<Incident, 'id'>) => {
    const created = await guarded(() => incidentsApi.create(currentOrgId, i), 'Failed to log incident')
    setData(d => ({ ...d, incidents: [created, ...d.incidents] }))
    toast(tr("Incident \"{{value1}}\" logged", { value1: i.title }))
  }, [currentOrgId, guarded, toast])

  const updateIncident = useCallback(async (i: Incident) => {
    await guarded(() => incidentsApi.update(i.id, i), 'Failed to update incident')
    setData(d => ({ ...d, incidents: d.incidents.map(x => x.id === i.id ? { ...i, photoChanges: undefined } : x) }))
    toast(tr("Incident \"{{value1}}\" updated", { value1: i.title }))
  }, [guarded, toast])

  const deleteIncident = useCallback(async (id: string) => {
    const title = data.incidents.find(i => i.id === id)?.title
    await guarded(() => incidentsApi.delete(id), 'Failed to delete incident')
    setData(d => ({ ...d, incidents: d.incidents.filter(i => i.id !== id) }))
    toast(tr("Incident \"{{value1}}\" deleted", { value1: title }), 'info')
  }, [data.incidents, guarded, toast])

  // ── Knowledge ──
  const articleCommand = async (id: string, command: import('../api/types').ArticleCommand) => {
    await knowledgeApi.command(id, command)
    const saved = await knowledgeApi.get(id)
    if (currentOrgRef.current === currentOrgId)
      setData(d => ({ ...d, knowledgeArticles: d.knowledgeArticles.map(x => x.id === id ? saved : x) }))
  }

  const addKnowledge = useCallback(async (a: Omit<KnowledgeArticle, 'id' | 'updatedAt'>) => {
    const created = await guarded(() => knowledgeApi.create(currentOrgId, a), 'Failed to save article')
    setData(d => ({ ...d, knowledgeArticles: [created, ...d.knowledgeArticles] }))
    toast(tr("Article \"{{value1}}\" saved", { value1: a.title }))
  }, [currentOrgId, guarded, toast])

  const updateKnowledge = useCallback(async (a: KnowledgeArticle) => {
    await guarded(() => knowledgeApi.update(a.id, a), 'Failed to update article')
    const saved = await knowledgeApi.get(a.id).catch(() => ({ ...a, updatedAt: new Date().toISOString() }))
    setData(d => ({ ...d, knowledgeArticles: d.knowledgeArticles.map(x => x.id === a.id ? saved : x) }))
    toast(tr("Article \"{{value1}}\" updated", { value1: a.title }))
  }, [guarded, toast])

  const deleteKnowledge = useCallback(async (id: string) => {
    const title = data.knowledgeArticles.find(a => a.id === id)?.title
    await guarded(() => knowledgeApi.delete(id), 'Failed to delete article')
    setData(d => ({ ...d, knowledgeArticles: d.knowledgeArticles.filter(a => a.id !== id) }))
    toast(tr("Article \"{{value1}}\" deleted", { value1: title }), 'info')
  }, [data.knowledgeArticles, guarded, toast])

  const toggleStarKnowledge = useCallback(async (id: string) => {
    const { starred } = await guarded(() => knowledgeApi.toggleStar(id), 'Failed to update article')
    setData(d => ({ ...d, knowledgeArticles: d.knowledgeArticles.map(a => a.id === id ? { ...a, starred } : a) }))
  }, [guarded])

  // Projects

  const addProject = useCallback(async (p: Omit<Project, 'id' | 'createdAt' | 'taskCount'>) => {
  const created = await guarded(() => projectsApi.create(currentOrgId, p), 'Failed to add project')
    setData(d => ({ ...d, projects: [created, ...d.projects] }))
    toast(tr("Project \"{{value1}}\" created", { value1: p.name }))
    return created
  }, [currentOrgId, guarded, toast])

  const updateProject = useCallback(async (p: Project) => {
    await guarded(() => projectsApi.update(p.id, p), 'Failed to update project')
    setData(d => ({ ...d, projects: d.projects.map(x => x.id === p.id ? p : x) }))
    toast(tr("Project \"{{value1}}\" updated", { value1: p.name }))
  }, [guarded, toast])

  const deleteProject = useCallback(async (id: string) => {
    const name = data.projects.find(p => p.id === id)?.name
    await guarded(() => projectsApi.delete(id), 'Failed to delete project')
    setData(d => ({
      ...d,
      projects: d.projects.filter(p => p.id !== id),
      tasks: d.tasks.map(t => t.projectId === id ? { ...t, projectId: undefined } : t), // matches SetNull server-side
    }))
    toast(tr("Project \"{{value1}}\" deleted", { value1: name }), 'info')
  }, [data.projects, guarded, toast])

  // ── Tasks ──
  const addTask = useCallback(async (t: Omit<Task, 'id' | 'createdAt'>) => {
    const created = await guarded(() => tasksApi.create(currentOrgId, t), 'Failed to add task')
    setData(d => ({ ...d, tasks: [created, ...d.tasks] }))
    toast(tr("Task \"{{value1}}\" added", { value1: t.title }))
  }, [currentOrgId, guarded, toast])

  const updateTask = useCallback(async (t: Task) => {
    await guarded(() => tasksApi.update(t.id, t), 'Failed to update task')
    const saved = { ...t, photoChanges: undefined }
    setData(d => ({ ...d, tasks: d.tasks.map(x => x.id === t.id ? saved : x) }))
    toast(tr("Task \"{{value1}}\" updated", { value1: t.title }))
  }, [guarded, toast])

  const updateTaskStatus = useCallback(async (id: string, status: Task['status']) => {
    const result = await guarded(() => tasksApi.updateStatus(id, status), 'Failed to update task')
    if (currentOrgRef.current === currentOrgId) setData(previous => ({ ...previous, tasks: previous.tasks.map(task => task.id === id ? { ...task, status: result.status } : task) }))
  }, [currentOrgId, guarded])

  const deleteTask = useCallback(async (id: string) => {
    const title = data.tasks.find(t => t.id === id)?.title
    await guarded(() => tasksApi.delete(id), 'Failed to delete task')
    setData(d => ({ ...d, tasks: d.tasks.filter(t => t.id !== id) }))
    toast(tr("Task \"{{value1}}\" deleted", { value1: title }), 'info')
  }, [data.tasks, guarded, toast])

  // ── Groups ──
  const addGroup = useCallback(async (g: Omit<Group, 'id' | 'createdAt'>) => {
    const created = await guarded(() => groupsApi.create(currentOrgId, g), 'Failed to add group')
    setData(d => ({ ...d, groups: [created, ...d.groups] }))
    toast(tr("Group \"{{value1}}\" added", { value1: g.name }))
  }, [currentOrgId, guarded, toast])

  const updateGroup = useCallback(async (g: Group) => {
    await guarded(() => groupsApi.update(g.id, g), 'Failed to update group')
    setData(d => ({ ...d, groups: d.groups.map(x => x.id === g.id ? g : x) }))
    toast(tr("Group \"{{value1}}\" updated", { value1: g.name }))
  }, [guarded, toast])

  const deleteGroup = useCallback(async (id: string) => {
    const name = data.groups.find(g => g.id === id)?.name
    await guarded(() => groupsApi.delete(id), 'Failed to delete group')
    setData(d => ({ ...d, groups: d.groups.filter(g => g.id !== id) }))
    toast(tr("Group \"{{value1}}\" deleted", { value1: name }), 'info')
  }, [data.groups, guarded, toast])

  // ── Warranties ──
  const reloadWarranties = useCallback(async () => {
    const warranties = await guarded(() => warrantyApi.getAll(currentOrgId), 'Failed to reload warranties data')
    setData(d => ({ ...d, warrantyItems: warranties}))
    toast(tr("Warranties loaded"), 'info')
  }, [guarded, toast, currentOrgId])

  const addWarranty = useCallback(async (w: Omit<WarrantyItem, 'status'>) => {
    const created = await guarded(() => warrantyApi.create(currentOrgId, w), 'Failed to add warranty')
    setData(d => ({ ...d, warrantyItems: [created, ...d.warrantyItems] }))
    toast(tr("Warranty \"{{value1}}\" added", { value1: w.name }))
  }, [currentOrgId, guarded, toast])

  const updateWarranty = useCallback(async (w: WarrantyItem) => {
    await guarded(() => warrantyApi.update(w.id, w), 'Failed to update warranty')
    setData(d => ({ ...d, warrantyItems: d.warrantyItems.map(x => x.id === w.id ? w : x) }))
    toast(tr("Warranty \"{{value1}}\" updated", { value1: w.name }))
  }, [guarded, toast])

  const deleteWarranty = useCallback(async (id: string) => {
    const name = data.warrantyItems.find(w => w.id === id)?.name
    await guarded(() => warrantyApi.delete(id), 'Failed to delete warranty')
    setData(d => ({ ...d, warrantyItems: d.warrantyItems.filter(w => w.id !== id) }))
    toast(tr("Warranty \"{{value1}}\" deleted", { value1: name }), 'info')
  }, [data.warrantyItems, guarded, toast])

  const toggleStarWarranty = useCallback(async (id: string) => {
    const { starred } = await guarded(() => warrantyApi.toggleStar(id), 'Failed to update warranty')
    setData(d => ({ ...d, warrantyItems: d.warrantyItems.map(w => w.id === id ? { ...w, starred } : w) }))
  }, [guarded])

  const uploadWarrantyDocument = useCallback(async (id: string, file: File) => {
    const updated = await guarded(() => warrantyApi.uploadDocument(id, file), 'Failed to upload document')
    setData(d => ({ ...d, warrantyItems: d.warrantyItems.map(w => w.id === id ? updated : w) }))
    toast(tr("Document uploaded"))
  }, [guarded, toast])

  const orderedData = useMemo(() => ({ ...data,
    assets: orderRecords(data.assets),
    passwords: orderRecords(data.passwords),
    licenses: orderRecords(data.licenses),
    contacts: orderRecords(data.contacts),
    contracts: orderRecords(data.contracts),
    plans: orderRecords(data.plans),
    incidents: orderRecords(data.incidents),
    knowledgeArticles: orderRecords(data.knowledgeArticles),
    tasks: orderRecords(data.tasks),
    projects: orderRecords(data.projects),
    groups: orderRecords(data.groups),
    warrantyItems: orderRecords(data.warrantyItems),
    subnets: orderRecords(data.subnets).map(subnet => ({ ...subnet, ips: orderRecords(subnet.ips) })),
  }), [data])

  // Never expose data from the previous organization or permission revision to sidebar/search consumers.
  const visibleData = loadOrganizationData && isAuthenticated && !currentOrgArchived && access && loadedAccess === access ? orderedData : emptyOrgState()
  const value = {
    access, accessError, hiddenModules, canRead, canWrite,
    orgs, orgsLoading, orgsError, refreshOrgs, setOrgArchived, currentOrg, switchOrg, addOrg, updateOrg,inviteMember, removeMember, deleteOrg, restoreOrg,
    ...visibleData,
    failedResources,
    isLoading: loadOrganizationData && (isLoading || (!!access && loadedAccess !== access)),
    toasts, dismissToast, toast,
    reloadInventory: async () => {
      const inventory = await inventoryApi.list(currentOrgId)
      if (currentOrgRef.current === currentOrgId) setData(d => ({ ...d, inventory }))
    },
    addAsset, reloadAssets, moveAssets, updateAsset, deleteAsset, toggleStarAsset,
    addPassword, importPasswords, reloadPasswords, updatePassword, deletePassword, toggleStarPassword, revealPassword,
    syncNetworkAssets, addSubnet, updateSubnet, deleteSubnet, addIPEntry, reserveIPEntries, updateIPEntry, deleteIPEntry,
    addLicense, updateLicense, deleteLicense, toggleStarLicense,
    addContact, updateContact, deleteContact, toggleStarContact,
    reloadContracts, addContract, uploadContractDocument, updateContract, deleteContract, toggleStarContract,
    addPlan, updatePlan, deletePlan,
    addIncident, updateIncident, deleteIncident,
    articleCommand, addKnowledge, updateKnowledge, deleteKnowledge, toggleStarKnowledge,
    addTask, updateTask, updateTaskStatus, deleteTask,
    addProject, updateProject, deleteProject,
    addGroup, updateGroup, deleteGroup,
    reloadWarranties, addWarranty, updateWarranty, deleteWarranty, toggleStarWarranty, uploadWarrantyDocument,
  }

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>
}
