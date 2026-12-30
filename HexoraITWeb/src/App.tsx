import { auditApi } from './api/audit'
import { tr, useLocale } from './i18n'
import { lazy, Suspense, useState, useEffect, useRef, type ReactNode } from 'react'
import { AuthProvider } from './context/AuthContext'
import { AppProvider } from './context/AppProvider'
import Login from './components/Login'
import Layout from './components/Layout'
import ToastContainer from './components/ui/Toast'
import { useAuth } from './context/useAuth'
import { useApp } from './context/useApp'
import PermissionGate from './components/PermissionGate'
import ItemContextMenu from './components/ui/ItemContextMenu'
import type { ContextResource } from './components/ui/contextItems'
import { changeWorkspaceLocation, readWorkspaceView, useWorkspaceLocation, type View } from './lib/workspaceHistory'

const AuditStudio = lazy(() => import('./components/AuditStudio'))
const OrganizationAuditHistory = lazy(() => import('./components/OrganizationAuditHistory'))
const OrganizationDocumentation = lazy(() => import('./components/OrganizationDocumentation'))
const OrganizationHub = lazy(() => import('./components/OrganizationHub'))
const OrganizationCustomization = lazy(() => import('./components/OrganizationCustomization'))
const Dashboard = lazy(() => import('./components/Dashboard'))
const InventoryLedger = lazy(() => import('./components/InventoryLedger'))
const StocktakePage = lazy(() => import('./components/StocktakePage'))
const AssetInventory = lazy(() => import('./components/AssetInventory'))
const AssetDetails = lazy(() => import('./components/AssetDetails'))
const PasswordVault = lazy(() => import('./components/PasswordVault'))
const Networks = lazy(() => import('./components/Networks'))
const Licenses = lazy(() => import('./components/Licenses'))
const Operations = lazy(() => import('./components/Operations'))
const Contacts = lazy(() => import('./components/Contacts'))
const Contracts = lazy(() => import('./components/Contracts'))
const Plans = lazy(() => import('./components/Plans'))
const IncidentLog = lazy(() => import('./components/IncidentLog'))
const KnowledgeBase = lazy(() => import('./components/KnowledgeBase'))
const Tasks = lazy(() => import('./components/Tasks'))
const Groups = lazy(() => import('./components/Groups'))
const Warranty = lazy(() => import('./components/Warranty'))
const Settings = lazy(() => import('./components/Settings'))
const AdminPanel = lazy(() => import('./components/AdminPanel'))
const FileExplorer = lazy(() => import('./components/FileExplorer'))
const PrivateNotes = lazy(() => import('./components/PrivateNotes'))
const ClientReports = lazy(() => import('./components/ClientReports'))
const UserGuide = lazy(() => import('./components/UserGuide'))

export type { View } from './lib/workspaceHistory'
export type NavigateWorkspace = (view: View, id?: string, options?: { organizationId?: string; replace?: boolean; create?: boolean; section?: 'activity' | 'relations' | 'rack' }) => void

const AUDIT_PATH = `${import.meta.env.BASE_URL}audyt`
const isAuditPath = (path: string) => path === AUDIT_PATH || path === AUDIT_PATH + '/'

function AuthenticatedApp() {
  useLocale()
  const { logout, user } = useAuth()
  const url = useWorkspaceLocation()
  const fallback = user?.systemRole === 'Client' ? 'reports' : 'home'
  const view = readWorkspaceView(url, AUDIT_PATH, fallback)
  const href = url.href
  useEffect(() => {
    const current = new URL(href)
    if (current.searchParams.get('view') !== 'audit-history' || window.location.href !== href) return
    current.searchParams.set('view', 'audits')
    changeWorkspaceLocation(current, { replace: true, state: window.history.state })
  }, [href])
  const inAudit = view === 'audit-studio'
  const [auditOpened, setAuditOpened] = useState(inAudit)
  if (inAudit && !auditOpened) setAuditOpened(true)
  const organizationId = url.searchParams.get('org')
  const draftRequest = useRef(0)
  const [operationDraft, setOperationDraft] = useState<{ organizationId: string; resources: ContextResource[]; request: number }>()

  useEffect(() => {
    const clearDraft = () => setOperationDraft(undefined)
    window.addEventListener('popstate', clearDraft)
    return () => window.removeEventListener('popstate', clearDraft)
  }, [])

  const returningFromAudit = useRef(false)
  useEffect(() => { if (!inAudit) returningFromAudit.current = false }, [inAudit])
  const leaveAudit = () => {
    if (returningFromAudit.current) return
    if (window.history.state?.enteredFromHexora) {
      returningFromAudit.current = true
      window.history.back()
    } else {
      changeWorkspaceLocation(new URL(import.meta.env.BASE_URL, url), { replace: true })
    }
  }

  const navigate: NavigateWorkspace = (v, id, options) => {
    const next = new URL(v === 'audit-studio' ? AUDIT_PATH : import.meta.env.BASE_URL, url)
    if (v !== 'audit-studio' && v !== fallback) next.searchParams.set('view', v)
    if (v === 'asset-detail') {
      const asset = id ?? (view === 'asset-detail' ? url.searchParams.get('item') : null)
      if (asset) next.searchParams.set('item', asset)
      if (options?.section === 'relations' || options?.section === 'rack') next.searchParams.set('section', options.section)
    }
    if (id && ['inventory', 'incidents', 'tasks', 'licenses', 'warranty', 'contracts', 'plans', 'knowledge', 'contacts'].includes(v)) next.searchParams.set('record', id)
    if (id && v === 'audits') next.searchParams.set('audit', id)
    if (id && v === 'operations') next.searchParams.set('operation', id)
    if (options?.create && ['incidents', 'tasks', 'assets'].includes(v)) next.searchParams.set('create', '1')
    if (v === 'settings' && options?.section === 'activity') next.searchParams.set('section', options.section)
    if (v !== 'home' && v !== 'help' && v !== 'adminpanel') {
      let org = organizationId
      try { org = localStorage.getItem('current_org_id') || org } catch { /* use the current route */ }
      org = options?.organizationId ?? org
      if (org) next.searchParams.set('org', org)
    }
    if (next.href === url.href) return
    auditApi.report('navigation', v === 'audit-studio' ? AUDIT_PATH : '/' + v)
    setOperationDraft(undefined)
    changeWorkspaceLocation(next, {
      state: v === 'audit-studio' && !inAudit ? { enteredFromHexora: true } : null,
      replace: options?.replace,
    })
  }

  const content = (() => {
    switch (view) {
      case 'home': return <OrganizationHub navigate={navigate} />
      case 'audits': return <OrganizationAuditHistory onStudio={() => navigate('audit-studio')} />
      case 'organization-documentation': return <OrganizationDocumentation />
      case 'organization-customization': return <OrganizationCustomization onExport={() => navigate('organization-documentation')} />
      case 'help': return <UserGuide />
      case 'reports': return <ClientReports navigate={navigate} />
      case 'dashboard':    return <Dashboard navigate={navigate} />
      case 'stocktake': return <StocktakePage onBack={() => navigate('assets')} />
      case 'assets':       return <AssetInventory navigate={navigate} />
      case 'asset-detail': return <AssetDetails key={url.searchParams.get('item')} assetId={url.searchParams.get('item')} navigate={navigate} />
      case 'passwords':    return <PasswordVault />
      case 'private-notes': return <PrivateNotes />
      case 'files': return <FileExplorer />
      case 'networks':     return <Networks />
      case 'licenses':     return <Licenses />
      case 'operations':   return <Operations draft={operationDraft} />
      case 'contacts':     return <Contacts />
      case 'contracts':    return <Contracts />
      case 'plans':        return <Plans />
      case 'incidents':    return <IncidentLog />
      case 'inventory':    return <InventoryLedger />
      case 'knowledge':    return <KnowledgeBase />
      case 'tasks':        return <Tasks />
      case 'groups':       return <Groups />
      case 'warranty':     return <Warranty />
      case 'diagram':      return <FileExplorer networkProjects />
      case 'settings':     return <Settings navigate={navigate} />
      case 'adminpanel':   return <AdminPanel />
      default:             return null
    }
  })()

  return (
    <AppProvider loadOrganizationData={['dashboard', 'inventory', 'assets', 'stocktake', 'asset-detail', 'passwords', 'networks', 'licenses', 'contacts', 'contracts', 'plans', 'incidents', 'knowledge', 'tasks', 'groups', 'warranty', 'operations'].includes(view)}>
      {/* Keep Studio mounted on return so pending local saves can finish. */}
      {auditOpened && <div hidden={!inAudit}>
        <Suspense fallback={(
          <div className="flex h-dvh items-center justify-center bg-navy-950">
            <span className="text-xs font-mono text-ink-muted">{tr('loading...')}</span>
          </div>
        )}>
          <AuditStudio onBack={leaveAudit} onHistory={() => navigate('audits')} />
        </Suspense>
      </div>}
      <OrganizationHistory organizationId={organizationId}>
      <OrganizationLifecycleRedirect view={view} navigate={next => navigate(next, undefined, { replace: true })} />
      {!inAudit && <ItemContextMenu onCreate={(organizationId, resources) => {
        navigate('operations')
        setOperationDraft({ organizationId, resources, request: ++draftRequest.current })
      }}>
        <Layout currentView={view} navigate={navigate} onLogout={logout}>
          <PermissionGate view={view}>
            <Suspense fallback={(
              <div className="flex min-h-64 items-center justify-center">
                <span className="text-xs font-mono text-ink-muted">{tr('loading...')}</span>
              </div>
            )}>
              {content}
            </Suspense>
          </PermissionGate>
        </Layout>
      </ItemContextMenu>}
      </OrganizationHistory>
      <ToastContainer/>
    </AppProvider>
  )
}

function OrganizationHistory({ organizationId, children }: { organizationId: string | null; children: ReactNode }) {
  const { currentOrg, orgs, orgsLoading, switchOrg } = useApp()
  const requested = orgs.find(org => org.id === organizationId)
  useEffect(() => {
    if (requested && !requested.isArchived && requested.id !== currentOrg?.id) switchOrg(requested.id)
  }, [requested, currentOrg?.id, switchOrg])

  if (!organizationId || organizationId === currentOrg?.id) return children
  if (orgsLoading || (requested && !requested.isArchived))
    return <p role="status" className="p-6 text-sm text-ink-muted">{tr('Loading organization permissions…')}</p>
  return <div className="space-y-3 p-6 text-sm">
    <p role="alert">{tr('Access forbidden')}</p>
    <a href={import.meta.env.BASE_URL} className="text-ink-link">{tr('All organizations')}</a>
  </div>
}

function OrganizationLifecycleRedirect({ view, navigate }: { view: View; navigate: (view: View) => void }) {
  const { currentOrg } = useApp()
  const { user } = useAuth()
  useEffect(() => {
    if (currentOrg?.isArchived && !['home', 'settings', 'help', 'adminpanel'].includes(view) && user?.systemRole !== 'Client') navigate('home')
  }, [currentOrg?.isArchived, view, user?.systemRole, navigate])
  return null
}

function Gate() {
  useLocale()
  const { isAuthenticated, isLoading } = useAuth()
  useEffect(() => {
    const path = window.location.pathname
    if (path !== '/' && !isAuditPath(path)) {
      const probe = /\/(?:\.env|\.git|wp-admin|wp-login|phpmyadmin|actuator|server-status)|\.\.%2f|\.\.\//i.test(path)
      auditApi.report(probe ? 'security_probe' : 'client_not_found', path)
    }
  }, [])

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-navy-950">
        <span className="text-xs font-mono text-ink-muted">{tr("loading...")}</span>
      </div>
    )
  }

  if (!isAuthenticated) return <Login />

  return <AuthenticatedApp />
}

export default function App() {
  useLocale()
  const [blocked, setBlocked] = useState(false)
  useEffect(() => {
    const deny = () => setBlocked(true)
    window.addEventListener('hexorait-ip-blocked', deny)
    return () => window.removeEventListener('hexorait-ip-blocked', deny)
  }, [])
  if (blocked) return <main className="grid min-h-dvh place-items-center bg-navy-950 p-6 text-center text-ink-primary">
    <p role="alert">{tr('Your IP address is blocked. Contact your administrator.')}</p>
  </main>
  return (
    <AuthProvider>
      <Gate />
    </AuthProvider>
  )
}
