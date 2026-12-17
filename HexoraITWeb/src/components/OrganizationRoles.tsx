import { contextItem } from './ui/contextItems'
import { tr, useLocale } from '../i18n'
import { useEffect, useState } from 'react'
import { rolesApi, type SupportCard } from '../api/roles'
import { organizationsApi } from '../api/resources'
import { ApiError } from '../api/http'
import { useApp } from '../context/useApp'
import { MODULE_ID, RESOURCES } from '../lib/permissions'
import type { OrganizationRole, OrgMember, OrgRole, ResourcePermission } from '../api/types'

const inputClass = 'w-full rounded-lg border border-edge-default bg-navy-700 px-3 py-2 text-sm text-ink-primary'
const buttonClass = 'rounded-lg border border-edge-default px-3 py-2 text-xs text-ink-primary hover:bg-navy-700 disabled:opacity-50'

function newRole(): OrganizationRole {
  return {
    id: '', name: '', permissions: RESOURCES.map(resource => ({
      resource, resourceId: MODULE_ID, canRead: false, canWrite: false,
    })),
  }
}

export default function OrganizationRoles() {
  useLocale()
  const { currentOrg, access } = useApp()
  if (!currentOrg || !access?.canManageRoles) {
    return <p role="alert" className="p-5 text-ink-muted">{tr("Only organization owners and administrators can manage roles.")}</p>
  }
  return <RoleEditor key={currentOrg.id} orgId={currentOrg.id} orgName={currentOrg.name} owner={currentOrg.role === 'Owner'} />
}

function RoleEditor({ orgId, orgName, owner }: { orgId: string; orgName: string; owner: boolean }) {
  useLocale()
  const { toast, orgs } = useApp()
  const [section, setSection] = useState('roles')
  const [clientId, setClientId] = useState('')
  const [card, setCard] = useState<SupportCard | null>(null)
  const [logoBusy, setLogoBusy] = useState(false)
  const [client, setClient] = useState({ email: '', displayName: '', password: '' })
  const [copyRole, setCopyRole] = useState<OrganizationRole | null>(null)
  const [targets, setTargets] = useState<string[]>([])
  const [confirmOverwrite, setConfirmOverwrite] = useState(false)
  const [conflicts, setConflicts] = useState<string[]>([])
  const [roles, setRoles] = useState<OrganizationRole[]>([])
  const [members, setMembers] = useState<OrgMember[]>([])
  const [draft, setDraft] = useState<OrganizationRole | null>(null)
  const [busy, setBusy] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [resource, setResource] = useState('assets')
  const [options, setOptions] = useState<{ id: string; name: string }[]>([])
  const [resourceId, setResourceId] = useState('')
  const [email, setEmail] = useState('')
  const [inviteRole, setInviteRole] = useState('ReadOnly')

  useEffect(() => {
    let cancelled = false
    Promise.all([rolesApi.list(orgId), organizationsApi.getMembers(orgId)])
      .then(([nextRoles, nextMembers]) => {
        if (!cancelled) { setRoles(nextRoles); setMembers(nextMembers) }
      })
      .catch(err => { if (!cancelled) setError(err instanceof Error ? err.message : tr("Failed to load roles")) })
      .finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
  }, [orgId])

  useEffect(() => {
    let cancelled = false
    rolesApi.resources(orgId, resource)
      .then(items => { if (!cancelled) { setOptions(items); setResourceId('') } })
      .catch(() => { if (!cancelled) { setOptions([]); setError(tr("Failed to load resource options")) } })
    return () => { cancelled = true }
  }, [orgId, resource])

  const run = async (action: () => Promise<void>) => {
    setBusy(true)
    setError('')
    try {
      await action()
      window.dispatchEvent(new Event('organization-access-changed'))
    } catch (err) {
      setError(err instanceof Error ? err.message : tr("Operation failed"))
    } finally { setBusy(false) }
  }

  const save = () => run(async () => {
    if (!draft) return
    if (clientId) await rolesApi.saveClientPermissions(orgId, clientId, draft)
    else if (draft.id) await rolesApi.update(orgId, draft)
    else await rolesApi.create(orgId, draft)
    setRoles(await rolesApi.list(orgId))
    setDraft(null)
    setClientId('')
    toast(tr("Organization role saved"))
  })

  const setRule = (resource: string, id: string, field: 'canRead' | 'canWrite', checked: boolean) => {
    setDraft(previous => {
      if (!previous) return previous
      const existing = previous.permissions.find(p => p.resource === resource && p.resourceId === id)
      const rule: ResourcePermission = { resource, resourceId: id, canRead: false, canWrite: false, ...existing, [field]: checked }
      if (field === 'canRead' && !checked) rule.canWrite = false
      if (field === 'canWrite' && checked) rule.canRead = true
      return { ...previous, permissions: [...previous.permissions.filter(p => p.resource !== resource || p.resourceId !== id), rule] }
    })
  }

  const assignment = (value: string) => roles.some(r => r.id === value)
    ? { role: 'ReadOnly' as OrgRole, customRoleId: value }
    : { role: value as OrgRole, customRoleId: undefined }

  const roleOptions = <>
    <option value="ReadOnly">{tr("Read Only")}</option>
    <option value="Member">{tr("Member")}</option>
    {owner && <option value="Admin">{tr("Admin")}</option>}
    {roles.map(role => <option key={role.id} value={role.id}>{role.name}</option>)}
  </>

  if (loading) return <p className="p-5 text-ink-muted">{tr("Loading roles…")}</p>

  return (
    <div className="space-y-5 text-ink-primary">
      <nav aria-label={tr('Organization management')} className="flex flex-wrap gap-2 border-b border-edge-default pb-4">
        {([['roles', 'Organization roles'], ['members', 'Member roles'], ['clients', 'Clients'], ['create-client', 'Create client account'], ['add-member', 'Add an existing user']] as const).map(([id, title]) =>
          <button key={id} aria-pressed={section === id} className={`${buttonClass} ${section === id ? 'bg-blue-500/15 text-blue-300 border-blue-500/40' : ''}`} onClick={() => { setSection(id); setCard(null); setDraft(null); setClientId('') }}>{tr(title)}</button>)}
      </nav>
      {error && <p role="alert" className="text-sm text-red-400">{error}</p>}
      {section === 'roles' && <section className="space-y-4 rounded-xl border border-edge-default bg-navy-800 p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div><h2 className="font-semibold">{tr("Organization roles")}</h2><p className="text-xs text-ink-muted">{orgName}</p></div>
        <button className={buttonClass} disabled={busy} onClick={() => { setClientId(''); setDraft(newRole()) }}>{tr("New role")}</button>
      </div>
      <div className="space-y-2">
        {roles.length === 0 && <p className="text-sm text-ink-muted">{tr("No custom roles yet. Create a role and choose its permissions.")}</p>}
        {roles.map(role => (
          <div key={role.id} {...contextItem("roles", role.id, role.name, { link: false })} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-edge-default p-3">
            <span>{role.name}</span>
            <div className="flex flex-wrap gap-2">
              <button data-context-action={tr("Edit")} className={buttonClass} disabled={busy} onClick={() => { setClientId(''); setDraft(structuredClone(role)) }}>{tr("Edit")}</button>
              <button data-context-action={tr("Copy to organizations")} className={buttonClass} disabled={busy} onClick={() => { setCopyRole(role); setTargets([]); setConfirmOverwrite(false); setConflicts([]) }}>{tr('Copy to organizations')}</button>
              <button data-context-action={tr("Delete")} data-context-danger="true" className={buttonClass} disabled={busy || members.some(m => m.customRoleId === role.id)}
                title={tr("Only unassigned roles can be deleted")}
                onClick={() => { if (window.confirm(tr("Delete “{{name}}”?", { name: role.name }))) void run(async () => {
                  await rolesApi.delete(orgId, role.id)
                  setRoles(previous => previous.filter(r => r.id !== role.id))
                  if (draft?.id === role.id) setDraft(null)
                }) }}>{tr("Delete")}</button>
            </div>
          </div>
        ))}
      </div>

      </section>}

      {draft && (
        <fieldset disabled={busy} className="space-y-4 rounded-xl border border-edge-default bg-navy-800 p-4">
          <legend className="px-2 text-sm">{clientId ? tr('Client permissions') : draft.id ? tr("Edit role") : tr("Create role")}</legend>
          <label className="block text-xs">{tr("Role name")} <input className={`${inputClass} mt-1`} maxLength={100} value={draft.name}
              disabled={!!clientId} onChange={e => setDraft({ ...draft, name: e.target.value })} placeholder={tr("e.g. Caretaker")} />
          </label>
          <p className="text-xs text-ink-muted">{tr("Module permissions are the defaults. Write also allows creating resources. Individual rules override these defaults for the selected item.")}</p>
          <div className="flex gap-2">
            <button className={buttonClass} onClick={() => setDraft({ ...draft, permissions: RESOURCES.filter(r => !clientId || !['dashboard', 'settings', 'data-transfer'].includes(r)).map(resource => ({ resource, resourceId: MODULE_ID, canRead: true, canWrite: !clientId || !['tasks', 'incidents'].includes(resource) })) })}>{tr("Allow all")}</button>
            <button className={buttonClass} onClick={() => setDraft({ ...draft, permissions: [] })}>{tr("Deny all")}</button>
          </div>
          <table className="w-full text-sm">
            <thead><tr className="text-left text-ink-muted"><th className="py-2">{tr("Module")}</th><th>{tr("Read")}</th><th>{tr("Write")}</th></tr></thead>
            <tbody>{RESOURCES.filter(r => !clientId || !['dashboard', 'settings', 'data-transfer'].includes(r)).map(resource => {
              const rule = draft.permissions.find(p => p.resource === resource && p.resourceId === MODULE_ID)
              return <tr key={resource} className="border-t border-edge-subtle">
                <td className="py-2 capitalize">{tr(resource)}{resource === 'data-transfer' && <p className="mt-1 max-w-xs text-xs font-normal normal-case text-ink-muted">{tr('Read allows full export; write also allows import. Includes all shared modules and credentials, regardless of individual module rules.')}</p>}</td>
                <td><input type="checkbox" aria-label={tr("Read {{value1}}", { value1: tr(resource) })} checked={rule?.canRead ?? false} onChange={e => setRule(resource, MODULE_ID, 'canRead', e.target.checked)} /></td>
                <td><input type="checkbox" disabled={!!clientId && ['tasks', 'incidents'].includes(resource)} aria-label={tr("Write {{value1}}", { value1: tr(resource) })} checked={rule?.canWrite ?? false} onChange={e => setRule(resource, MODULE_ID, 'canWrite', e.target.checked)} /></td>
              </tr>
            })}</tbody>
          </table>
          <h3 className="text-sm font-semibold">{tr("Individual resource permissions")}</h3>
          <p className="text-xs text-ink-muted">{tr("An individual rule can grant or deny access, overriding the module default. To share only one item, disable module access and enable Read for that item. Removing a rule restores the module default. Network rules include their IP entries.")}</p>
          <div className="flex flex-wrap gap-2">
            <select aria-label={tr("Resource module")} className={inputClass} value={resource} onChange={e => { setResource(e.target.value); setOptions([]); setResourceId('') }}>
              {RESOURCES.filter(r => !['dashboard', 'diagram', 'settings', 'data-transfer'].includes(r) && !r.startsWith('audit-')).map(r => <option key={r} value={r}>{tr(r)}</option>)}
            </select>
            <select aria-label={tr("Individual resource")} className={inputClass} value={resourceId} onChange={e => setResourceId(e.target.value)}>
              <option value="">{tr("Choose a resource")}</option>
              {options.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
            </select>
            <button className={buttonClass} disabled={!resourceId || draft.permissions.some(p => p.resource === resource && p.resourceId === resourceId)} onClick={() => setRule(resource, resourceId, 'canRead', false)}>{tr("Add rule")}</button>
          </div>
          {draft.permissions.filter(p => p.resourceId !== MODULE_ID).map(rule => (
            <div key={`${rule.resource}/${rule.resourceId}`} className="space-y-2 rounded-lg border border-edge-subtle p-3 text-xs">
              <p className="break-all">{tr(rule.resource)}: {rule.resource === resource ? options.find(o => o.id === rule.resourceId)?.name ?? rule.resourceId : rule.resourceId}</p>
              <div className="flex items-center gap-4">
                <label><input type="checkbox" checked={rule.canRead} onChange={e => setRule(rule.resource, rule.resourceId, 'canRead', e.target.checked)} />  {tr("Read")}</label>
                <label><input type="checkbox" disabled={!!clientId && ['tasks', 'incidents'].includes(rule.resource)} checked={rule.canWrite} onChange={e => setRule(rule.resource, rule.resourceId, 'canWrite', e.target.checked)} />  {tr("Write")}</label>
                <button className={buttonClass} onClick={() => setDraft({ ...draft, permissions: draft.permissions.filter(p => p !== rule) })}>{tr("Remove rule")}</button>
              </div>
            </div>
          ))}
          <div className="flex gap-2">
            <button className={buttonClass} disabled={!draft.name.trim()} onClick={save}>{busy ? tr("Saving…") : tr("Save role")}</button>
            <button className={buttonClass} onClick={() => setDraft(null)}>{tr("Cancel")}</button>
          </div>
        </fieldset>
      )}

      {section === 'members' && <section className="space-y-4 rounded-xl border border-edge-default bg-navy-800 p-4">
      <h3 className="font-semibold">{tr("Member roles")}</h3>
      <p className="text-xs text-ink-muted">{tr("Changes apply to subsequent API requests. Open applications refresh permissions automatically.")}</p>
      {members.filter(m => m.systemRole !== 'Client').map(member => (
        <label key={member.userId} className="block space-y-1 text-xs">
          <span>{member.displayName || member.email} · {member.email}</span>
          <select className={inputClass} value={member.customRoleId ?? member.role}
            disabled={busy || member.role === 'Owner' || (!owner && member.role === 'Admin')}
            onChange={e => {
              const selected = assignment(e.target.value)
              void run(async () => {
                await rolesApi.assign(orgId, member.userId, selected.role, selected.customRoleId)
                setMembers(await organizationsApi.getMembers(orgId))
              })
            }}>
            {member.role === 'Owner' && <option value="Owner">{tr("Owner")}</option>}
            {!owner && member.role === 'Admin' && <option value="Admin">{tr("Admin")}</option>}
            {roleOptions}
          </select>
        </label>
      ))}
      </section>}
      {section === 'clients' && <section className="space-y-4 rounded-xl border border-edge-default bg-navy-800 p-4">
      <h3 className="font-semibold">{tr('Clients')}</h3>
      <p className="text-xs text-ink-muted">{tr('Clients belong to one organization. Reports and personal settings are always available.')}</p>
      {members.filter(m => m.systemRole === 'Client').map(member => <div key={member.userId} {...contextItem("clients", member.userId, member.displayName, { link: false })} className="flex flex-wrap items-center justify-between gap-3">
        <span>{member.displayName} · {member.email}</span>
        <button className={buttonClass} disabled={busy} onClick={() => run(async () => {
          const result = await rolesApi.support(orgId, member.userId)
          setCard(result.card)
          setDraft(null)
          setClientId(member.userId)
          setSection('support')
        })}>{tr('Support card')}</button>
        <button data-context-action={tr("Client permissions")} className={buttonClass} disabled={busy} onClick={() => run(async () => {
          const permissions = await rolesApi.clientPermissions(orgId, member.userId)
          setClientId(member.userId); setDraft({ id: '', name: member.displayName || member.email, permissions })
        })}>{tr('Client permissions')}</button>
      </div>)}
      </section>}
      {(section === 'create-client' || section === 'support') && <form onSubmit={e => { e.preventDefault(); void run(async () => {
        if (section === 'support') {
          await rolesApi.saveSupport(orgId, clientId, card)
          setSection('clients')
          setClientId('')
          setCard(null)
          toast(tr('Support card saved'))
          return
        }
        await rolesApi.createClient(orgId, { ...client, supportCard: card })
        setCard(null)
        setClient({ email: '', displayName: '', password: '' })
        setMembers(await organizationsApi.getMembers(orgId))
        toast(tr('Client account created'))
      }) }}>
        <fieldset disabled={busy} className="space-y-3 rounded-lg border border-edge-default p-4">
          <legend>{section === 'support' ? tr('Support card') + ' · ' + members.find(m => m.userId === clientId)?.displayName : tr('Create client account')}</legend>
          {section !== 'support' && <>
          <label className="block text-xs">{tr('Email')}<input required type="email" maxLength={256} className={inputClass} value={client.email} onChange={e => setClient({ ...client, email: e.target.value })} /></label>
          <label className="block text-xs">{tr('Display name')}<input required maxLength={200} className={inputClass} value={client.displayName} onChange={e => setClient({ ...client, displayName: e.target.value })} /></label>
          <label className="block text-xs">{tr('Password')}<input required type="password" autoComplete="new-password" minLength={15} maxLength={200} className={inputClass} value={client.password} onChange={e => setClient({ ...client, password: e.target.value })} /></label>
          </>}
          <div className="space-y-3 rounded-xl border border-edge-subtle bg-navy-900/40 p-4">
            <label className="flex items-center gap-2 text-sm font-medium">
              <input type="checkbox" checked={!!card} onChange={e => setCard(e.target.checked ? { company: '', caretakerId: '', phone: '', email: '' } : null)} />
              {tr('Show support card in client portal')}
            </label>
            {card && <div className="grid gap-3 text-xs sm:grid-cols-2">
              <label>{tr('Support team')}<input className={inputClass} required maxLength={100} value={card.company} onChange={e => setCard({ ...card, company: e.target.value })}/></label>
              <label>{tr('Caretaker')}<select className={inputClass} required value={card.caretakerId} onChange={e => {
                const person = members.find(m => m.userId === e.target.value)
                setCard({ ...card, caretakerId: e.target.value, email: person?.email ?? '' })
              }}>
                <option value="">{tr('Choose a caretaker')}</option>
                {members.filter(m => m.systemRole !== 'Client').map(m => <option key={m.userId} value={m.userId}>{m.displayName || m.email}</option>)}
              </select></label>
              <label>{tr('Contact email')}<input className={inputClass} type="email" required maxLength={254} value={card.email} onChange={e => setCard({ ...card, email: e.target.value })}/></label>
              <label>{tr('Phone')}<input className={inputClass} type="tel" required maxLength={40} value={card.phone} onChange={e => setCard({ ...card, phone: e.target.value })}/></label>
              <label className="min-w-0">{tr('Logo (PNG, JPEG or WebP)')}
                <input type="file" className={inputClass} disabled={logoBusy} accept="image/png,image/jpeg,image/webp" onChange={async e => {
                  const file = e.target.files?.[0]
                  if (!file) return
                  e.target.value = ''
                  setLogoBusy(true)
                  setError('')
                  try {
                    if (file.size > 5 * 1024 * 1024) throw Error()
                    const image = await createImageBitmap(file)
                    const scale = Math.min(1, 200 / image.width, 140 / image.height)
                    const canvas = document.createElement('canvas')
                    canvas.width = Math.max(1, Math.round(image.width * scale))
                    canvas.height = Math.max(1, Math.round(image.height * scale))
                    canvas.getContext('2d')!.drawImage(image, 0, 0, canvas.width, canvas.height)
                    image.close()
                    const logo = canvas.toDataURL('image/png')
                    setCard(previous => previous && { ...previous, logo })
                  } catch { setError(tr('Choose a valid image up to 5 MB.')) }
                  finally { setLogoBusy(false) }
                }}/>
              </label>
              {card.logo && <div className="flex items-center gap-3"><img src={card.logo} alt="" className="h-14 max-w-32 rounded bg-white object-contain p-1"/>
                <button type="button" className={buttonClass} onClick={() => setCard({ ...card, logo: undefined })}>{tr('Remove logo')}</button>
              </div>}
            </div>}
          </div>
          <button disabled={logoBusy} className={buttonClass}>{tr(section === 'support' ? 'Save Changes' : 'Create client account')}</button>
        </fieldset>
      </form>}
      {copyRole && <div role="dialog" aria-modal="true" aria-label={tr('Copy to organizations')} className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
        <div className="max-h-[85vh] overflow-auto w-full max-w-lg rounded-xl bg-navy-800 p-6 space-y-4">
          <h3>{tr('Copy to organizations')}: {copyRole.name}</h3>
          <p className="text-xs text-ink-muted">{tr('Only module permissions are copied. Existing individual restrictions and member assignments are preserved.')}</p>
          {orgs.filter(o => o.id !== orgId && ['Owner', 'Admin'].includes(o.role)).map(o => <label className="block" key={o.id}>
            <input type="checkbox" disabled={busy || confirmOverwrite} checked={targets.includes(o.id)} onChange={e => setTargets(prev => e.target.checked ? [...prev, o.id] : prev.filter(id => id !== o.id))} /> {o.name}
          </label>)}
          {confirmOverwrite && <p role="alert">{tr('Roles with this name already exist. Overwrite their module permissions?')} {conflicts.map(id => orgs.find(o => o.id === id)?.name ?? id).join(', ')}</p>}
          {error && <p role="alert" className="text-red-400">{error}</p>}
          <button className={buttonClass} disabled={busy || targets.length === 0} onClick={() => run(async () => {
            try { await rolesApi.copy(orgId, copyRole.id, targets, confirmOverwrite); setCopyRole(null); toast(tr('Roles copied')) }
            catch (err) {
              if (err instanceof ApiError && err.status === 409) {
                setConfirmOverwrite(true)
                const details = err.details as { organizationIds?: string[] } | undefined
                setConflicts(details?.organizationIds ?? targets)
              }
              else throw err
            }
          })}>{confirmOverwrite ? tr('Confirm overwrite') : tr('Copy')}</button>
          <button className={buttonClass} disabled={busy} onClick={() => setCopyRole(null)}>{tr('Cancel')}</button>
        </div>
      </div>}
      {section === 'add-member' && <fieldset disabled={busy} className="space-y-3 rounded-xl border border-edge-default bg-navy-800 p-4">
        <legend className="text-sm">{tr("Add an existing user")}</legend>
        <input className={inputClass} aria-label={tr("Member email")} placeholder={tr("person@company.com")} type="email" value={email} onChange={e => setEmail(e.target.value)} />
        <select className={inputClass} aria-label={tr("New member role")} value={inviteRole} onChange={e => setInviteRole(e.target.value)}>{roleOptions}</select>
        <button className={buttonClass} disabled={!email.trim()} onClick={() => run(async () => {
          const selected = assignment(inviteRole)
          await organizationsApi.inviteMember(orgId, email.trim(), selected.role, selected.customRoleId)
          setMembers(await organizationsApi.getMembers(orgId))
          setEmail('')
        })}>{tr("Add member")}</button>
      </fieldset>}
    </div>
  )
}
