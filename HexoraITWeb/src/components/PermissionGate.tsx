import { tr, useLocale } from '../i18n'
import type { ReactNode } from 'react'
import { ShieldAlert } from 'lucide-react'
import { useApp } from '../context/useApp'
import type { View } from '../App'
import { MODULE_ID } from '../lib/permissions'
import { useAuth } from '../context/useAuth'

export default function PermissionGate({ view, children }: { view: View; children: ReactNode }) {
  useLocale()
  const { user } = useAuth()
  const isClient = user?.systemRole === 'Client'
  const { access, accessError, canRead, canWrite, currentOrg, hiddenModules, isLoading } = useApp()
  // Static application help is available independently of organization access.
  if (view === 'home') return isClient ? <p className="workspace-notice px-6 py-3">{tr('Access forbidden')}</p> : children
  if (view === 'help') return children
  if (view === 'settings' && isClient) return children
  if ((view === 'adminpanel' && user?.systemRole === 'Admin') || ((!currentOrg || currentOrg.isArchived) && view === 'settings')) return children
  if (isClient && ['dashboard', 'private-notes', 'adminpanel'].includes(view)) return <p className="workspace-notice px-6 py-3">{tr('Access forbidden')}</p>
  if (view === 'reports' && !isClient) return <p className="workspace-notice px-6 py-3">{tr('Access forbidden')}</p>
  if (!currentOrg) return <div className="workspace-notice px-6 py-3 text-ink-muted">{isClient ? tr('No organization is assigned. Contact your caretaker.') : tr("Select or create an organization in Settings.")}</div>
  if (currentOrg.isArchived) return <div role="status" className="workspace-notice px-6 py-3 text-ink-muted">{tr("This organization is archived. Ask an owner or administrator to reactivate it.")}</div>
  if (accessError) return <div role="alert" className="workspace-notice px-6 py-3 text-red-400">{accessError}</div>
  if (!access) return <div className="workspace-notice px-6 py-3 text-ink-muted">{tr("Loading organization permissions…")}</div>
  if (view === 'settings' && canRead('data-transfer')) return children
  if (view === 'reports' && isClient) return children
  if (view === 'private-notes') return children
  if (view === 'audit-studio' && canRead('audit-history', MODULE_ID)) return children
  const resource = view === 'audits' ? 'audit-history' : view === 'diagram' ? 'files' : ['asset-detail', 'stocktake'].includes(view) ? 'assets' : ['organization-customization', 'organization-documentation'].includes(view) ? 'settings' : view
  if ((view === 'diagram' && hiddenModules.includes('diagram')) || !canRead(resource, resource === 'audit-history' ? MODULE_ID : undefined)) {
    return (
      <div role="alert" className="p-8 flex flex-col items-center gap-3 text-center text-ink-secondary">
        <ShieldAlert size={32} className="text-orange-400" />
        <h1 className="text-lg font-semibold text-ink-primary">{tr("Access forbidden")}</h1>
        <p>{tr("Your organization role does not allow access to this section. Contact an organization administrator.")}</p>
      </div>
    )
  }
  if (isLoading) return <div className="workspace-notice px-6 py-3 text-ink-muted">{tr("Loading organization data…")}</div>
  const hasIndividualWrite = access.permissions.some(p => p.resource === resource && p.canRead && p.canWrite)
  return <>{!canWrite(resource) && <p className="workspace-notice px-6 pt-3 text-xs text-ink-muted">{hasIndividualWrite ? tr("Changes are allowed only for individually authorized resources. Creating new resources is disabled.") : tr("Read-only access. Your role does not permit changes.")}</p>}{children}</>
}
