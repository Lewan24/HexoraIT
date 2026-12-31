import { nextServiceDate } from "../lib/serviceSchedule"
import type { CountSheet, CountRow } from '../lib/stocktake'
import type { InventoryEntry, InventoryRevision, ArticleSettings, ArticleRecord, ArticleCommand, AssetFieldChange, AssetLocation, AssetRelation, RackPanel, DevicePort, HardwareInput, NetworkCable } from './types'
import { ApiError } from "./errors"
import { formatIpAddress, parseIpRange, rangeOffset, subnetAddressKind } from "../lib/ipRange"
import { MODULE_ID, RESOURCES } from "../lib/permissions"
import type { AuditDetails, AuditInput, AuditUpdate, OrganizationAudit } from "./organizationAudits"
import type { NetworkSyncResult, OrganizationActivityItem } from "./resources"
import { DEMO_ACCOUNTS, DEMO_STORAGE_KEY } from "../demo"

const TOKEN_KEY = "auth_token"
const ORG_ID = "10000000-0000-0000-0000-000000000001"
const ADMIN_ID = "20000000-0000-0000-0000-000000000001"
const USER_ID = "20000000-0000-0000-0000-000000000002"

type Entity = Record<string, unknown> & {
  id: string
  organizationId?: string
}
type DemoUser = Entity & {
  email: string
  password: string
  displayName: string
  systemRole: "User" | "Admin" | "Client"
  isBlocked: boolean
  createdAt: string
}
type Membership = {
  supportCard?: import('./roles').SupportCard | null
  userId: string
  organizationId: string
  role: "ReadOnly" | "Member" | "Admin" | "Owner"
  customRoleId?: string
}
type ResourceName = "inventory" | "assets" | "passwords" | "subnets" | "licenses" | "contacts" | "contracts" | "plans" | "incidents" | "knowledge" | "projects" | "tasks" | "groups" | "warranties" | "folders" | "files"
const NETWORK_PROJECT_MIME = "application/vnd.hexora.network-project+json"
type DemoState = {
  users: DemoUser[]
  organizations: Entity[]
  memberships: Membership[]
  deletedOrganizationIds: string[]
  resources: Record<ResourceName, Entity[]>
  stocktakes?: (CountSheet & { org: string; user: string })[]
  assetLocations?: (AssetLocation & { organizationId: string })[]
  networkCables?: NetworkCable[]
  assetRelations?: AssetRelation[]
  passwordFolders?: Entity[]
  roles: Entity[]
  privateNotes?: Entity[]
  inventoryHistory?: Record<string, InventoryRevision[]>
  articleRecords?: Record<string, ArticleRecord[]>
  dashboards: Record<string, unknown>
  fileContents: Record<string, string>
  organizationAudits?: (OrganizationAudit & Partial<AuditDetails> & { organizationId: string; updates: (AuditUpdate & { authorId: string })[] })[]
  organizationActivity?: { organizationId: string; changes?: AssetFieldChange[]; event: OrganizationActivityItem & { changedFields?: string[] } }[]
}

const now = () => new Date().toISOString()
const id = () =>
  globalThis.crypto?.randomUUID?.() ??
  `demo-${Date.now()}-${Math.random().toString(16).slice(2)}`

function allPermissions(canWrite = true, canTransfer = false) {
  return RESOURCES.map((resource) => ({
    resource,
    resourceId: MODULE_ID,
    canRead: resource !== "data-transfer" || canTransfer,
    canWrite: resource === "data-transfer" ? canTransfer : canWrite,
  }))
}

function initialState(): DemoState {
  const createdAt = "2026-01-15T09:00:00.000Z"
  return {
    users: [
      {
        id: ADMIN_ID,
        email: DEMO_ACCOUNTS.admin.email,
        password: DEMO_ACCOUNTS.admin.password,
        displayName: "Demo Administrator",
        systemRole: "Admin",
        isBlocked: false,
        createdAt,
      },
      {
        id: USER_ID,
        email: DEMO_ACCOUNTS.user.email,
        password: DEMO_ACCOUNTS.user.password,
        displayName: "Demo User",
        systemRole: "User",
        isBlocked: false,
        createdAt,
      },
    ],
    organizations: [
      {
        id: ORG_ID,
        name: "HexoraIT Demo",
        color: "#2563eb",
        initials: "HD",
        description: "Public demo workspace stored only in this browser.",
      },
    ],
    memberships: [
      { userId: ADMIN_ID, organizationId: ORG_ID, role: "Owner" },
      { userId: USER_ID, organizationId: ORG_ID, role: "Member" },
    ],
    deletedOrganizationIds: [],
    resources: {
      inventory: [],
      assets: [
        {
          id: "a1",
          organizationId: ORG_ID,
          name: "HV-01",
          type: "Server",
          status: "online",
          location: "Server room",
          owner: "Infrastructure",
          ip: "10.20.0.10",
          updatedAt: createdAt,
          starred: true,
          tags: ["production", "hypervisor"],
          notes: "Demo virtualization host",
          serial: "DEMO-HV01",
        },
        {
          id: "a2",
          organizationId: ORG_ID,
          name: "FW-EDGE",
          type: "Network",
          status: "online",
          location: "Server room",
          owner: "Network",
          ip: "10.20.0.1",
          updatedAt: createdAt,
          starred: false,
          tags: ["firewall"],
          notes: "Demo edge firewall",
        },
      ],
      passwords: [
        {
          id: "p1",
          organizationId: ORG_ID,
          name: "Demo switch",
          username: "administrator",
          password: "demo-only-password",
          category: "Network",
          tags: ["demo"],
          updatedAt: createdAt,
          strength: "strong",
          starred: false,
          notes: "Not a real credential.",
        },
      ],
      subnets: [
        {
          id: "n1",
          organizationId: ORG_ID,
          name: "Servers",
          cidr: "10.20.0.0/24",
          vlan: 20,
          type: "LAN",
          gateway: "10.20.0.1",
          dns: "10.20.0.2",
          description: "Demo server network",
          ips: [
            {
              id: "ip1",
              ip: "10.20.0.10",
              label: "HV-01",
              status: "used",
              assetId: "a1",
              notes: "",
            },
          ],
        },
      ],
      licenses: [
        {
          id: "l1",
          organizationId: ORG_ID,
          name: "Endpoint Protection",
          vendor: "Demo Vendor",
          category: "Security",
          type: "Subscription",
          seats: 50,
          seatsUsed: 34,
          purchaseDate: "2026-01-01",
          expiryDate: "2027-01-01",
          cost: 2400,
          currency: "PLN",
          licenseKey: "DEMO-NOT-A-REAL-KEY",
          notes: "",
          starred: true,
          status: "active",
        },
      ],
      contacts: [
        {
          id: "c1",
          organizationId: ORG_ID,
          name: "Anna Nowak",
          company: "Demo Support",
          role: "Account manager",
          phone: "+48 000 000 000",
          email: "anna@example.invalid",
          description: "Demonstration contact",
          tags: ["support"],
          starred: false,
        },
      ],
      contracts: [
        {
          id: "co1",
          organizationId: ORG_ID,
          name: "Infrastructure support",
          vendor: "Demo Support",
          category: "Support",
          startDate: "2026-01-01",
          endDate: "2026-12-31",
          value: 12000,
          currency: "PLN",
          autoRenew: false,
          notes: "",
          starred: false,
          status: "active",
        },
      ],
      plans: [
        {
          id: "pl1",
          organizationId: ORG_ID,
          title: "Upgrade access switches",
          description: "Demonstration modernization plan",
          priority: "medium",
          status: "planned",
          targetDate: "2026-11-30",
          tags: ["network"],
          assetIds: ["a2"],
          estimatedCost: 18000,
          createdAt,
        },
      ],
      incidents: [
        {
          id: "i1",
          organizationId: ORG_ID,
          title: "Intermittent Wi-Fi",
          severity: "low",
          status: "investigating",
          description: "Demo incident for application preview.",
          resolution: "",
          affectedSystems: ["Guest Wi-Fi"],
          occurredAt: createdAt,
          resolvedAt: null,
          tags: ["demo"],
        },
      ],
      knowledge: [
        {
          id: "k1",
          organizationId: ORG_ID,
          title: "Demo onboarding checklist",
          category: "Procedures",
          content:
            "This article is sample content. Changes are saved in your browser only.",
          tags: ["onboarding"],
          updatedAt: createdAt,
          starred: true,
        },
      ],
      projects: [
        {
          id: "pr1",
          organizationId: ORG_ID,
          name: "Office refresh",
          description: "Demo infrastructure refresh project",
          color: "#7c3aed",
          createdAt,
          taskCount: 1,
        },
      ],
      tasks: [
        {
          id: "t1",
          organizationId: ORG_ID,
          title: "Inventory network cabinet",
          description: "Verify demo assets",
          priority: "medium",
          status: "in-progress",
          assignee: "Demo User",
          dueDate: "2026-10-15",
          tags: ["inventory"],
          createdAt,
          createdByUserId: ADMIN_ID,
          createdByName: "Demo Administrator",
          projectId: "pr1",
        },
      ],
      groups: [
        {
          id: "g1",
          organizationId: ORG_ID,
          name: "IT Administrators",
          type: "AD Security",
          description: "Demo privileged group",
          purpose: "Administration",
          members: ["Demo Administrator"],
          linkedAssets: ["a1"],
          tags: ["privileged"],
          createdAt,
        },
      ],
      warranties: [
        {
          id: "w1",
          organizationId: ORG_ID,
          name: "HV-01",
          vendor: "Demo Hardware",
          serialNumber: "DEMO-HV01",
          purchaseDate: "2026-01-01",
          warrantyEndDate: "2029-01-01",
          warrantyType: "On-Site NBD",
          contactName: "Demo Support",
          contactPhone: "+48 000 000 000",
          contactEmail: "support@example.invalid",
          notes: "",
          assetId: "a1",
          starred: false,
          status: "active",
        },
      ],
      folders: [
        { id: "f1", organizationId: ORG_ID, name: "Procedures", createdAt },
      ],
      files: [],
    },
    roles: [],
    dashboards: {},
    fileContents: {},
  }
}

function readState(): DemoState {
  try {
    const value = localStorage.getItem(DEMO_STORAGE_KEY)
    if (value) {
      const parsed = JSON.parse(value) as DemoState
      parsed.resources.inventory ??= []
      return parsed
    }
  } catch {
    /* Fall back to a fresh in-memory-compatible state. */
  }
  const state = initialState()
  writeState(state)
  return state
}

const activityResources: Record<ResourceName, string> = {
  inventory: 'InventoryEntry', assets: 'Asset', passwords: 'PasswordEntry', subnets: 'Subnet', licenses: 'License', contacts: 'Contact',
  contracts: 'Contract', plans: 'Plan', incidents: 'Incident', knowledge: 'KnowledgeArticle',
  projects: 'Project', tasks: 'WorkTask', groups: 'Group', warranties: 'WarrantyItem', folders: 'FileFolder', files: 'StoredFile',
}

function activityRows(state: DemoState) {
  type Row = { resource: string; organizationId: string; item: Entity }
  const rows = new Map<string, Row>()
  const add = (resource: string, organizationId: string, item: Entity) =>
    rows.set(`${organizationId}/${resource}/${item.id}`, { resource, organizationId, item })
  for (const org of state.organizations) {
    add('Organization', org.id, { ...org, isDeleted: state.deletedOrganizationIds.includes(org.id) })
  }
  for (const member of state.memberships) add('UserOrganization', member.organizationId, { ...member, id: member.userId })
  for (const role of state.roles) if (role.organizationId) add('OrganizationRole', role.organizationId, role)
  for (const key of Object.keys(activityResources) as ResourceName[]) {
    for (const item of state.resources[key] ?? []) {
      if (!item.organizationId) continue
      if (key === 'subnets') {
        const { ips, ...subnet } = item
        add('Subnet', item.organizationId, subnet)
        for (const ip of (ips ?? []) as Entity[]) add('IPEntry', item.organizationId, { ...ip, subnetId: item.id })
      } else add(activityResources[key], item.organizationId, item)
    }
  }
  return rows
}

function retainedActivity(state: DemoState, organizationId: string, retentionDays = 7) {
  const cutoff = Date.now() - retentionDays * 86_400_000
  return (state.organizationActivity ?? []).filter(row => row.organizationId === organizationId && Date.parse(row.event.occurredAt) >= cutoff)
}

function trackActivity(state: DemoState, previous: DemoState) {
  const token = localStorage.getItem(TOKEN_KEY)
  const user = token?.startsWith('demo:') ? state.users.find(item => item.id === token.slice(5)) : undefined
  if (!user || user.isBlocked) return
  const before = activityRows(previous)
  const after = activityRows(state)
  const occurredAt = now()
  const activity = state.organizations.flatMap(org => retainedActivity(previous, org.id, Number(org.activityRetentionDays ?? 7)))
  const emitted: typeof activity = []
  for (const key of new Set([...before.keys(), ...after.keys()])) {
    const oldRow = before.get(key), newRow = after.get(key)
    const { resource, organizationId, item } = (newRow ?? oldRow)!
    const oldItem = oldRow?.item
    const label = (value?: Entity) => {
      if (resource === 'PasswordEntry' || !value) return null
      const field = resource === 'IPEntry' ? value.ip : value.name ?? value.title ?? value.label
      return typeof field === 'string' ? field.slice(0, 260) : null
    }
    const oldName = label(oldItem)
    const name = label(item)
    const add = (action: string, previousName: string | null = null) => {
      const fields = resource !== 'Asset' ? [] : action === 'renamed' ? ['name'] : action === 'reordered' ? ['sortIndex'] :
        action === 'updated' ? ['type', 'status', 'location', 'owner', 'technicalOwner', 'criticality', 'ip', 'serial', 'tags', 'notes', 'specifications', 'starred']
          .filter(field => JSON.stringify(oldItem?.[field]) !== JSON.stringify(item[field])) : []
      const fieldName = (field: string) => field.charAt(0).toUpperCase() + field.slice(1)
      const format = (value: unknown) => value == null ? null : Array.isArray(value) ? value.join(', ') : String(value)
      emitted.push({
        organizationId,
        changes: fields.filter(field => field !== 'notes' && field !== 'specifications').map(field => ({
          field: fieldName(field), oldValue: format(oldItem?.[field]), newValue: format(item[field]),
        })),
        event: { id: id(), occurredAt, actorId: user.id, actorName: user.displayName, action,
          resource, resourceId: item.id, resourceName: name, previousName,
          ...(resource === 'Asset' ? { changedFields: fields.map(fieldName) } : {}) },
      })
    }
    if (!oldRow) { add('created'); continue }
    if (!newRow) { add('deleted'); continue }
    const changes = new Set(Object.keys({ ...oldItem, ...item }).filter(field =>
      field !== 'updatedAt' && JSON.stringify(oldItem?.[field]) !== JSON.stringify(item[field])))
    if (changes.delete('isDeleted')) add(item.isDeleted ? 'deleted' : 'restored')
    if (changes.delete('isArchived')) { changes.delete('archivedAt'); add(item.isArchived ? 'archived' : 'restored') }
    if (changes.delete('activityRetentionDays')) add('retention-updated')
    if (oldName !== name) {
      for (const field of ['name', 'title', 'label']) changes.delete(field)
      if (resource === 'IPEntry') changes.delete('ip')
      add(resource === 'IPEntry' ? 'address-updated' : 'renamed', oldName)
    }
    if (['folderId', 'parentFolderId', 'subnetId', 'x', 'y'].map(field => changes.delete(field)).some(Boolean)) add('moved')
    if (changes.delete('sortIndex')) add('reordered')
    if ((resource === 'StoredFile' && state.fileContents[item.id] !== previous.fileContents[item.id]) ||
        (['Contract', 'WarrantyItem'].includes(resource) && state.fileContents[`document:${item.id}`] !== previous.fileContents[`document:${item.id}`])) {
      for (const field of ['size', 'mimeType', 'document', 'contentRevision']) changes.delete(field)
      add('content-updated')
    }
    if (changes.size) add('updated')
  }
  state.organizationActivity = [...emitted, ...activity]
}

function writeState(state: DemoState) {
  try {
    const previous = localStorage.getItem(DEMO_STORAGE_KEY)
    if (previous) trackActivity(state, JSON.parse(previous) as DemoState)
    localStorage.setItem(DEMO_STORAGE_KEY, JSON.stringify(state))
  } catch {
    throw new ApiError(
      507,
      "Demo storage is full or unavailable. Reset the demo and try again.",
    )
  }
}

function actor(state: DemoState): DemoUser {
  let token: string | null = null
  try {
    token = localStorage.getItem(TOKEN_KEY)
  } catch {
    /* handled below */
  }
  const user = token?.startsWith("demo:")
    ? state.users.find((item) => item.id === token.slice(5))
    : undefined
  if (!user || user.isBlocked)
    throw new ApiError(401, "Demo session expired. Please sign in again.")
  return user
}

function publicUser(user: DemoUser) {
  return {
    id: user.id,
    email: user.email,
    displayName: user.displayName,
    systemRole: user.systemRole,
  }
}

function authResponse(state: DemoState, user: DemoUser) {
  return {
    token: `demo:${user.id}`,
    expiresAt: "2099-12-31T23:59:59.000Z",
    user: publicUser(user),
    organizations: state.memberships
      .filter((m) => m.userId === user.id)
      .map((m) => {
        const organization = state.organizations.find(
          (o) => o.id === m.organizationId,
        )!
        return { id: organization.id, name: organization.name, role: m.role }
      }),
  }
}

function parseBody(body: unknown): Record<string, unknown> {
  if (typeof body === "string" && body)
    return JSON.parse(body) as Record<string, unknown>
  return (body ?? {}) as Record<string, unknown>
}

function organizationId(url: URL) {
  const value = url.searchParams.get("organizationId")
  if (!value) throw new ApiError(400, "Organization is required.")
  return value
}

function ensureAdmin(user: DemoUser) {
  if (user.systemRole !== "Admin")
    throw new ApiError(403, "Administrator access is required.")
}

function entityStatus(collection: string, item: Entity): Entity {
  if (collection === "plans") return { ...item, subnetIds: item.subnetIds ?? [] }
  const today = new Date().toISOString().slice(0, 10)
  if (collection === "licenses")
    return {
      ...item,
      status: String(item.expiryDate) < today ? "expired" : "active",
    }
  if (collection === "contracts")
    return {
      ...item,
      status: String(item.endDate) < today ? "expired" : "active",
    }
  if (collection === "warranties")
    return {
      ...item,
      status: String(item.warrantyEndDate) < today ? "expired" : "active",
    }
  return item
}

function memberDto(state: DemoState, membership: Membership) {
  const user = state.users.find((u) => u.id === membership.userId)!
  const role = membership.customRoleId
    ? state.roles.find((r) => r.id === membership.customRoleId)
    : undefined
  return {
    userId: user.id,
    email: user.email,
    displayName: user.displayName,
    role: membership.role,
    customRoleId: membership.customRoleId,
    customRoleName: role?.name,
    systemRole: user.systemRole,
  }
}

function demoPermission(state: DemoState, user: DemoUser, orgId: string, resource: string, write = false, resourceId = MODULE_ID) {
  if (state.deletedOrganizationIds.includes(orgId)) return false
  const member = state.memberships.find(m => m.userId === user.id && m.organizationId === orgId)
  if (!member || (user.systemRole === 'Client' && (!member.customRoleId || (['tasks', 'incidents'].includes(resource) && write)))) return false
  if (!member.customRoleId) return !write || member.role !== 'ReadOnly'
  const rules = (state.roles.find(role => role.id === member.customRoleId)?.permissions ?? []) as { resource: string; resourceId: string; canRead: boolean; canWrite: boolean }[]
  const rule = rules.find(rule => rule.resource === resource && rule.resourceId === resourceId) ?? rules.find(rule => rule.resource === resource && rule.resourceId === MODULE_ID)
  return !!rule?.canRead && (!write || rule.canWrite)
}
function readableAssetIds(state: DemoState, user: DemoUser, orgId: string) {
  return new Set(state.resources.assets.filter(a => a.organizationId === orgId &&
    demoPermission(state, user, orgId, 'assets', false, a.id)).map(a => a.id))
}

function withVisibleLinks(file: Entity, visible: Set<string>) {
  return { ...file, assetIds: Array.isArray(file.assetIds) ? file.assetIds.filter(id => visible.has(id)) : [] }
}

function mergeAssetIds(ids: unknown, existing: unknown, available: Set<string>) {
  const hidden = Array.isArray(existing) ? existing.filter(id => !available.has(id)) : []
  if (!Array.isArray(ids) || ids.length + hidden.length > 1000 || new Set(ids).size !== ids.length || ids.some(id => !available.has(id)))
    throw new ApiError(400, "Invalid asset selection.")
  return [...hidden, ...ids]
}

function compareDemoOrder(a: Entity, b: Entity) {
  return Number(a.sortIndex ?? Number.MAX_SAFE_INTEGER) - Number(b.sortIndex ?? Number.MAX_SAFE_INTEGER) || a.id.localeCompare(b.id)
}
// Numeric address parsing for the browser-only demo. Production uses IPAddress and transactional EF updates.
function demoAddress(value: string): { value: bigint; bits: number } | undefined {
  const input = value.trim().toLowerCase()
  if (!input.includes(':')) {
    const parts = input.split('.')
    if (parts.length !== 4 || parts.some(part => !/^(0|[1-9]\d{0,2})$/.test(part) || Number(part) > 255)) return
    return { value: parts.reduce((sum, part) => sum * 256n + BigInt(part), 0n), bits: 32 }
  }
  if (input.includes('%') || !/^[0-9a-f:]+$/.test(input) || input.split('::').length > 2) return
  const halves = input.split('::'), left = halves[0] ? halves[0].split(':') : [], right = halves[1] ? halves[1].split(':') : []
  const missing = 8 - left.length - right.length
  if ((halves.length === 1 && missing !== 0) || (halves.length === 2 && missing < 1)) return
  const words = [...left, ...Array(halves.length === 2 ? missing : 0).fill('0'), ...right]
  if (words.length !== 8 || words.some(word => !/^[0-9a-f]{1,4}$/.test(word))) return
  return { value: words.reduce((sum, word) => sum * 65536n + BigInt('0x' + word), 0n), bits: 128 }
}

async function dataUrl(file: File): Promise<string> {
  const bytes = new Uint8Array(await file.arrayBuffer())
  let binary = ""
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return `data:${file.type || "application/octet-stream"};base64,${btoa(binary)}`
}

function syncPatchPorts(rack: Entity, device: Entity, cords: import('./types').PatchCord[], connected: boolean) {
  for (const cord of cords) {
    const panel = (rack.panels as RackPanel[]).find(p => p.id === cord.panelId)!
    panel.ports[cord.panelPort-1]!.connected = connected
    const ports = device.ports as DevicePort[]
    ports[cord.switchPort-1]!.connected = connected
  }
  for (const asset of [rack, device]) {
    asset.hardwareVersion = Number(asset.hardwareVersion ?? 0) + 1
    asset.updatedAt = now()
  }
}

function validPortSize(value: unknown) {
  return value == null || (typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= 256)
}

function saveTaskPhotos(state: DemoState, task: Entity, body: Record<string, unknown>) {
  const changes = body.photoChanges as { id: string; content: string | null }[] | undefined
  delete body.photoChanges
  delete body.photoIds
  delete task.photoChanges
  if (!changes?.length) return
  const ids = new Set((task.photoIds ?? []) as string[])
  for (const { id, content } of changes) {
    const key = 'photo:' + task.id + ':' + id
    if (content === null) {
      if (!ids.delete(id)) throw new ApiError(400, 'Unknown photo')
      delete state.fileContents[key]
    } else {
      if (ids.has(id) || !content.startsWith('/9j/') || content.length > 2666668) throw new ApiError(400, 'Invalid photo')
      ids.add(id)
      state.fileContents[key] = 'data:image/jpeg;base64,' + content
    }
  }
  if (ids.size > 5) throw new ApiError(400, 'Too many photos')
  task.photoIds = [...ids]
}

function dataUrlBlob(value?: string): Blob {
  if (!value)
    return new Blob(["Demo file content is not available."], {
      type: "text/plain",
    })
  const [header = "", encoded = ""] = value.split(",")
  const mimeType =
    header.match(/^data:(.*?);/)?.[1] ?? "application/octet-stream"
  const binary = atob(encoded)
  return new Blob([Uint8Array.from(binary, (char) => char.charCodeAt(0))], {
    type: mimeType,
  })
}

function demoInventory(state: DemoState, user: DemoUser, method: string, url: URL, body: Record<string, unknown>) {
  const [, , recordId, action] = url.pathname.split('/')
  const entries = state.resources.inventory
  const existing = entries.find(e => e.id === recordId)
  const org = existing?.organizationId ?? url.searchParams.get('organizationId')
  if (!org || (recordId && !existing) || (method === 'PUT' && org !== organizationId(url))) throw new ApiError(404, 'Inventory entry not found')
  const rows = entries.filter(e => e.organizationId === org)
  const visible = readableAssetIds(state, user, org)
  const histories = state.inventoryHistory ??= {}
  if (method === 'GET') {
    if (!recordId) return rows.filter(r => demoPermission(state, user, org, 'inventory', false, r.id))
      .sort((a, b) => String(a.number).localeCompare(String(b.number))).map(e => withVisibleLinks(e, visible))
    if (!demoPermission(state, user, org, 'inventory', false, recordId)) throw new ApiError(404, 'Inventory entry not found')
    const page = Number(url.searchParams.get('page') ?? 1)
    if (action !== 'history' || !Number.isInteger(page) || page < 1) throw new ApiError(400, 'Bad request')
    return (histories[recordId] ?? []).slice((page - 1) * 20, page * 20)
      .map(r => ({ ...r, assetIds: r.assetIds.filter(id => visible.has(id)) }))
  }
  if (!demoPermission(state, user, org, 'inventory', true, recordId)) throw new ApiError(403, 'Access forbidden.')
  if (method === 'DELETE' && existing) {
    if ((existing.assetIds as string[]).length || Number(url.searchParams.get('version')) !== existing.version) throw new ApiError(409, 'Inventory conflict')
    entries.splice(entries.indexOf(existing), 1)
    delete histories[existing.id]
    writeState(state)
    return
  }
  const input = body as unknown as InventoryEntry
  const { fields, receivedOn, unitValue, quantity } = input
  const number = input.number.trim(), name = input.name.trim()
  const assetIds = mergeAssetIds(input.assetIds, existing?.assetIds, visible)
  const key = (s: string) => s.trim().normalize().toUpperCase()
  if (!name || !number || !Number.isInteger(quantity) || quantity < 1 || quantity > 1000000 || assetIds.length > quantity ||
      (unitValue != null && (unitValue < 0 || unitValue >= 1e10 || Number(unitValue.toFixed(2)) !== unitValue)) ||
      fields.length > 40 || fields.some(f => !f.label.trim()) || new Set(fields.map(f => key(f.label))).size !== fields.length)
    throw new ApiError(400, 'Invalid inventory values')
  if ((existing && input.version !== existing.version) || rows.some(r => r !== existing &&
      (key(String(r.number)) === key(number) || (r.assetIds as string[]).some(id => assetIds.includes(id))))) throw new ApiError(409, 'Inventory conflict')
  const values = { number, name, fields, receivedOn, unitValue, quantity, assetIds }
  const item = existing ?? { id: id(), organizationId: org }
  Object.assign(item, values, { version: Number(existing?.version ?? 0) + 1 })
  if (!existing) entries.push(item)
  const history = histories[item.id] ??= []
  history.unshift({ ...values, actor: user.displayName, at: now() })
  writeState(state)
  return item.id
}

function demoArticle(state: DemoState, user: DemoUser, method: string, url: URL, body: Record<string, unknown>) {
  const [, , articleId, action] = url.pathname.split('/')
  const articles = state.resources.knowledge
  const article = articles.find(a => a.id === articleId)
  const org = articleId ? article?.organizationId : organizationId(url)
  if (!org) throw new ApiError(404, 'Article not found')
  const write = (a: Entity) => demoPermission(state, user, org, 'knowledge', true, a.id)
  const read = (a: Entity) => a.organizationId === org && demoPermission(state, user, org, 'knowledge', false, a.id)
    && (!a.state || a.state === 'published' || write(a))
  const visible = readableAssetIds(state, user, org)
  const result = (a: Entity) => withVisibleLinks(a, visible)
  if (article && !read(article)) throw new ApiError(404, 'Article not found')
  if (method === 'GET' && !action) return article ? result(article) : articles.filter(read).map(result).sort(compareDemoOrder)
  if (article ? !write(article) : !demoPermission(state, user, org, 'knowledge', true)) throw new ApiError(403, 'Access forbidden')
  const a = article ?? { id: id(), organizationId: org, version: 1, state: 'published', steps: [], starred: false } as Entity
  const histories = state.articleRecords ??= {}
  const entries = histories[a.id] ??= []
  const actor = user.displayName
  const record = (kind: ArticleRecord['kind'], reason = '') => {
    const { title, content, category, tags, steps = [], state: status = 'published' } = a
    const snapshot = structuredClone({ title, content, category, tags, steps, state: status }) as ArticleRecord['snapshot']
    entries.unshift({ id: id(), version: Number(a.version ?? 1), kind, actor: kind === 'baseline' ? '' : actor, reason, snapshot,
      at: kind === 'baseline' ? String(a.updatedAt) : now(), confirmations: [] })
  }
  const baseline = () => { if (!entries.some(r => r.kind === 'version' || r.kind === 'baseline')) record('baseline') }
  const revise = (reason: string) => {
    if (article) a.version = Number(a.version ?? 1) + 1
    a.updatedAt = now()
    a.changeToken = id()
    record('version', reason)
  }
  const deadline = () => a.reviewDays ? new Date(Date.parse(String(a.verifiedAt ?? now())) + Number(a.reviewDays) * 86400000).toISOString().slice(0, 10) : null
  if (article && action === 'history' && method === 'GET') {
    const page = Number(url.searchParams.get('page') ?? 1)
    if (!Number.isInteger(page) || page < 1) throw new ApiError(400, 'Invalid page')
    return entries.slice((page - 1) * 10, page * 10)
  }
  if (article && action === 'actions' && method === 'POST') {
    const command = body as unknown as ArticleCommand
    if (command.action !== 'confirm' && command.changeToken !== a.changeToken) throw new ApiError(409, 'Reload article')
    const entry = entries.find(r => r.id === command.recordId)
    const status = a.state ?? 'published'
    if (command.action === 'confirm') {
      if (entry?.kind !== 'run' || entry.confirmations.length !== command.step || !entry.snapshot.steps[command.step]) throw new ApiError(409, 'Invalid step')
      entry.confirmations.push({ actor, at: now() })
    } else if (command.action === 'start' && status === 'published' && Array.isArray(a.steps) && a.steps.length) {
      record('run')
    } else if (command.action === 'verify' && status === 'published') {
      a.verifiedAt = now()
      a.requiresReview = false
      a.nextReview = deadline()
      a.changeToken = id()
      record('verified')
    } else {
      baseline()
      if (command.action === 'restore' && entry && ['version', 'baseline'].includes(entry.kind) && command.reason?.trim())
        Object.assign(a, structuredClone(entry.snapshot), { state: 'draft' })
      else if (command.action === 'submit' && status === 'draft') a.state = 'pending'
      else if (command.action === 'publish' && status === 'pending') Object.assign(a, { state: 'published', verifiedAt: now(), requiresReview: false })
      else if (command.action === 'retire' && status === 'published') a.state = 'retired'
      else if (command.action === 'draft' && ['pending', 'retired'].includes(String(status))) a.state = 'draft'
      else throw new ApiError(400, 'Invalid state')
      revise(command.reason ?? '')
    }
  } else if (article && action === 'star' && method === 'PATCH') {
    a.starred = !a.starred
    writeState(state)
    return { starred: a.starred }
  } else if (article && method === 'DELETE' && !action) {
    articles.splice(articles.indexOf(a), 1)
    delete histories[a.id]
  } else if (!action && (article ? method === 'PUT' : method === 'POST')) {
    const settings = body.settings as ArticleSettings | undefined
    if (a.state === 'retired' || (article && settings && settings.changeToken !== a.changeToken)) throw new ApiError(409, 'Reload article')
    if (article) baseline()
    for (const key of ['title', 'content', 'tags', 'category']) if (key in body) a[key] = body[key]
    if (body.assetIds != null) a.assetIds = mergeAssetIds(body.assetIds, a.assetIds, visible)
    if (settings) {
      if (settings.reviewDays != null && (!Number.isInteger(settings.reviewDays) || settings.reviewDays < 1 || settings.reviewDays > 3650))
        throw new ApiError(400, 'Invalid cycle')
      a.owner = settings.owner.trim()
      a.reviewDays = settings.reviewDays
      a.nextReview = settings.nextReview || deadline()
      a.steps = settings.steps
    }
    if (settings?.draft || a.state === 'pending') a.state = 'draft'
    revise(settings?.reason ?? '')
    if (!article) articles.push(a)
  } else throw new ApiError(400, 'Invalid request')
  writeState(state)
  return !article ? result(a) : undefined
}

async function request<T>(
  method: string,
  path: string,
  rawBody?: unknown,
  responseType: "json" | "text" | "blob" = "json",
): Promise<T> {
  await Promise.resolve()
  const url = new URL(path, "https://demo.local")
  const route = url.pathname
  const body = parseBody(rawBody)
  const state = readState()

  if (route === "/auth/login" && method === "POST") {
    const email = String(body.email ?? "").toLowerCase()
    const user = state.users.find(
      (item) =>
        item.email.toLowerCase() === email && item.password === body.password,
    )
    if (!user || user.isBlocked)
      throw new ApiError(401, "Invalid demo email or password.")
    return authResponse(state, user) as T
  }
  if (route === "/auth/register")
    throw new ApiError(
      403,
      "Account registration is disabled in the public demo.",
    )

  const user = actor(state)
  if (route === "/auth/me" && method === "GET") return publicUser(user) as T
  if (route === "/auth/me" && method === "PUT") {
    user.displayName = String(body.displayName ?? user.displayName)
    writeState(state)
    return undefined as T
  }
  if (route === "/auth/change-password" && method === "POST") {
    if (user.password !== body.currentPassword)
      throw new ApiError(400, "Current password is incorrect.")
    user.password = String(body.newPassword)
    writeState(state)
    return undefined as T
  }
  if (route === "/version" || route === "/version/latest") return "demo" as T

  if (route === "/admin/users" && method === "GET") {
    ensureAdmin(user)
    return state.users.map((item) => ({
      id: item.id,
      email: item.email,
      displayName: item.displayName,
      systemRole: item.systemRole,
      isBlocked: item.isBlocked,
      createdAt: item.createdAt,
    })) as T
  }
  if (route === "/admin/users" && method === "POST") {
    ensureAdmin(user)
    if (
      state.users.some(
        (item) => item.email.toLowerCase() === String(body.email).toLowerCase(),
      )
    )
      throw new ApiError(409, "A user with this email already exists.")
    const created = {
      id: id(),
      email: String(body.email),
      password: String(body.password),
      displayName: String(body.displayName),
      systemRole: body.systemRole as DemoUser["systemRole"],
      isBlocked: false,
      createdAt: now(),
    } as DemoUser
    state.users.push(created)
    writeState(state)
    return {
      id: created.id,
      email: created.email,
      displayName: created.displayName,
      systemRole: created.systemRole,
      isBlocked: created.isBlocked,
      createdAt: created.createdAt,
    } as T
  }
  const editUser = route.match(/^\/admin\/users\/([^/]+)$/)
  if (editUser && method === "PUT") {
    ensureAdmin(user)
    const target = state.users.find(item => item.id === editUser[1])
    if (!target) throw new ApiError(404, "User not found.")
    const email = String(body.email ?? "").trim().toLowerCase()
    const displayName = String(body.displayName ?? "").trim()
    if (!email || !displayName) throw new ApiError(400, "Invalid name or email address.")
    if (state.users.some(item => item.id !== target.id && item.email.toLowerCase() === email))
      throw new ApiError(409, "An account with this email already exists.")
    target.email = email
    target.displayName = displayName
    writeState(state)
    return { id: target.id, email, displayName, systemRole: target.systemRole, isBlocked: target.isBlocked, createdAt: target.createdAt } as T
  }
  const adminMatch = route.match(
    /^\/admin\/users\/([^/]+)\/(block|role|reset-password)$/,
  )
  if (adminMatch) {
    ensureAdmin(user)
    const target = state.users.find((item) => item.id === adminMatch[1])
    if (!target) throw new ApiError(404, "User not found.")
    if (adminMatch[2] === "block")
      target.isBlocked = url.searchParams.get("blocked") === "true"
    if (adminMatch[2] === "role")
      target.systemRole = (body.systemRole as DemoUser["systemRole"])
    if (adminMatch[2] === "reset-password")
      target.password = String(body.newPassword)
    writeState(state)
    return undefined as T
  }

  if (route === "/organizations" && method === "GET") {
    return state.memberships
      .filter(
        (m) =>
          m.userId === user.id &&
          !state.deletedOrganizationIds.includes(m.organizationId),
      )
      .map((m) => {
        const org = state.organizations.find((o) => o.id === m.organizationId)!
        return { ...org, isTemporary: org.isTemporary ?? false, isArchived: org.isArchived ?? false, archivedAt: org.archivedAt ?? null, role: m.role }
      }) as T
  }
  if (route === "/organizations/deleted" && method === "GET") {
    return state.memberships
      .filter(
        (m) =>
          m.userId === user.id &&
          state.deletedOrganizationIds.includes(m.organizationId),
      )
      .map((m) => {
        const org = state.organizations.find((o) => o.id === m.organizationId)!
        return { ...org, isTemporary: org.isTemporary ?? false, isArchived: org.isArchived ?? false, archivedAt: org.archivedAt ?? null, role: m.role }
      }) as T
  }
  if (route === "/organizations" && method === "POST") {
    const temporary = body.isTemporary === true
    const defaultHidden = temporary ? RESOURCES.filter(resource => !['data-transfer', 'dashboard', 'settings', 'assets', 'passwords', 'contacts', 'contracts', 'knowledge', 'files'].includes(resource)) : []
    const hiddenModules = body.hiddenModules ?? defaultHidden
    if (!Array.isArray(hiddenModules) || hiddenModules.some(module => !RESOURCES.includes(module) || ['dashboard', 'settings', 'data-transfer'].includes(module))) throw new ApiError(400, "Invalid organization modules.")
    const created = { ...body, id: id(), isTemporary: temporary, isArchived: false, archivedAt: null, hiddenModules } as Entity
    state.organizations.push(created)
    state.memberships.push({
      userId: user.id,
      organizationId: created.id,
      role: "Owner",
    })
    writeState(state)
    return created as T
  }

  const orgMatch = route.match(/^\/organizations\/([^/]+)(?:\/(.*))?$/)
  if (orgMatch) {
    const orgId = orgMatch[1]!
    const tail = orgMatch[2] ?? ""
    const org = state.organizations.find((item) => item.id === orgId)
    if (!org) throw new ApiError(404, "Organization not found.")
    if (tail === 'reports' || tail.startsWith('reports/')) {
      const member = state.memberships.find(m => m.userId === user.id && m.organizationId === orgId)
      if (!member || user.systemRole !== 'Client' || org.isArchived || state.deletedOrganizationIds.includes(orgId))
        throw new ApiError(403, 'Access forbidden.')
      const mine = state.resources.tasks.filter(t => t.organizationId === orgId && t.createdByUserId === user.id)
      const incidents = state.resources.incidents.filter(t => t.organizationId === orgId && t.createdByUserId === user.id)
      const editableIncident = (i: Entity) => !i.clientEditLocked && i.status === 'open'
      const editable = (task: Entity) => !task.clientEditLocked && task.status === 'todo' && !task.assignee
      if (tail === 'reports/portal' && method === 'GET') {
        const card = url.searchParams.get('part') === 'reports' ? null : member.supportCard
        const person = card && state.users.find(u => u.id === card.caretakerId && !u.isBlocked && u.systemRole !== 'Client' &&
          state.memberships.some(m => m.organizationId === orgId && m.userId === u.id))
        if (url.searchParams.get('part') === 'contact') return { card, caretaker: person?.displayName } as T
        return { card, caretaker: person?.displayName, reports: mine.reverse().map(t => ({
          id: t.id, title: t.title, description: t.description, priority: t.priority, createdAt: t.createdAt,
          status: t.status, canEdit: editable(t), photoIds: t.photoIds,
        })), incidents: incidents.reverse().map(i => ({
          id: i.id, title: i.title, description: i.description, severity: i.severity, createdAt: i.createdAt,
          status: i.status, occurredAt: i.occurredAt, affectedSystems: i.affectedSystems, photoIds: i.photoIds, canEdit: editableIncident(i),
        })) } as T
      }
      const fields = { title: String(body.title ?? '').trim(), description: String(body.description ?? '').trim(), priority: body.priority }
      if (tail === 'reports/incidents' || tail.startsWith('reports/incidents/')) {
        const creating = tail === 'reports/incidents' && method === 'POST'
        const item = creating ? { id: id(), organizationId: orgId, createdByUserId: user.id, createdByName: user.displayName,
          status: 'open', resolution: '', tags: [], assetIds: [], createdAt: now() } :
          incidents.find(i => method === 'PUT' && tail === 'reports/incidents/' + i.id)
        if (!item) throw new ApiError(404, 'Unknown report.')
        if (!editableIncident(item)) throw new ApiError(409, 'Report locked.')
        if (!fields.title || !fields.description || !['low','medium','high','critical'].includes(String(body.severity)) ||
          !Array.isArray(body.affectedSystems) || body.affectedSystems.length > 30 ||
          !(Date.parse(String(body.occurredAt)) <= Date.now() + 300000)) throw new ApiError(400, 'Invalid report.')
        saveTaskPhotos(state, item, body)
        Object.assign(item, { title: fields.title, description: fields.description, severity: body.severity,
          affectedSystems: body.affectedSystems, occurredAt: body.occurredAt })
        if (creating) state.resources.incidents.push(item)
        writeState(state)
        return (creating ? { id: item.id, title: fields.title, createdAt: item.createdAt } : undefined) as T
      }
      if (!fields.title || !fields.description || !['low','medium','high'].includes(String(fields.priority))) throw new ApiError(400, 'Invalid report.')
      if (tail === 'reports' && method === 'POST') {
        const task = { ...fields, id: id(), organizationId: orgId, createdByUserId: user.id, createdByName: user.displayName,
          status: 'todo', assignee: '', tags: [], assetIds: [], createdAt: now(), dueDate: '' }
        saveTaskPhotos(state, task, body)
        state.resources.tasks.push(task)
        writeState(state)
        return { id: task.id, title: task.title, createdAt: task.createdAt } as T
      }
      const task = mine.find(t => tail === 'reports/' + t.id)
      if (!task || method !== 'PUT') throw new ApiError(404, 'Unknown report.')
      if (!editable(task)) throw new ApiError(409, 'Report locked.')
      saveTaskPhotos(state, task, body)
      Object.assign(task, fields)
      writeState(state)
      return undefined as T
    }
    if (tail === 'clients' || tail.startsWith('clients/')) {
      const actor = state.memberships.find(m => m.userId === user.id && m.organizationId === orgId)
      if (!actor || actor.customRoleId || !['Owner','Admin'].includes(actor.role) || user.systemRole === 'Client') throw new ApiError(403, 'Access forbidden.')
      if (tail.endsWith('/support')) {
        const member = state.memberships.find(m => m.organizationId === orgId && tail === 'clients/' + m.userId + '/support')
        if (!member || !state.users.some(u => u.id === member.userId && u.systemRole === 'Client')) throw new ApiError(404, 'Unknown client.')
        if (method === 'GET') return { card: member.supportCard ?? null } as T
        if (method === 'PUT') {
          member.supportCard = body.card as Membership['supportCard']
          writeState(state)
          return undefined as T
        }
      }
    }
    if (tail.endsWith('/repository/state') && tail.startsWith('audit-history/'))
      return { available: false, availability: 'demo', initialized: false } as T
    if (tail.endsWith('/repository/shares') && tail.startsWith('audit-history/'))
      return { available: false, links: [], defaultLifetimeDays: 7, canCreate: false } as T
    if (tail.endsWith('/activity') && tail.startsWith('audit-history/'))
      return { items: [], next: null } as T
    if (tail.endsWith('/activity/verify') && tail.startsWith('audit-history/'))
      throw new ApiError(403, 'The audit chain is available only on the server.')
    if (tail === 'audit-history' || tail.startsWith('audit-history/')) {
      if (org.isArchived || state.deletedOrganizationIds.includes(orgId) ||
          (org.hiddenModules as string[] | undefined)?.includes('audit-history') ||
          !demoPermission(state, user, orgId, 'audit-history', method !== 'GET'))
        throw new ApiError(403, 'Access forbidden.')

      const audits = (state.organizationAudits ?? []).filter(audit => audit.organizationId === orgId)
      const [, auditId, collection, itemId] = tail.split('/')
      const audit = audits.find(audit => audit.id === auditId)
      const page = Number(url.searchParams.get('page') ?? 1)
      const paginate = (items: unknown[]) => {
        if (!Number.isInteger(page) || page < 1 || page > 10000) throw new ApiError(400, 'Invalid page.')
        return { items: items.slice((page - 1) * 25, page * 25), more: items.length > page * 25 }
      }

      if (method === 'GET' && tail === 'audit-history') {
        const archived = url.searchParams.get('archived')?.toLowerCase() ?? 'false'
        if (archived !== 'true' && archived !== 'false') throw new ApiError(400, 'Invalid archive filter.')
        const actionable = url.searchParams.get('actionable') === 'true'
        const items = audits.filter(audit => (audit.status === 'archived') === (archived === 'true') &&
          demoPermission(state, user, orgId, 'audit-history', false, audit.id) &&
          (!actionable || audit.status === 'planned' || audit.status === 'in-progress'))
          .sort((a, b) => actionable
            ? Number(b.status === 'in-progress') - Number(a.status === 'in-progress') ||
              a.auditDate.localeCompare(b.auditDate) || a.id.localeCompare(b.id)
            : b.auditDate.localeCompare(a.auditDate) || b.id.localeCompare(a.id))
        return paginate(items.map(({ id, title, auditDate, status, number, auditedOrganization }) =>
          ({ id, title, auditDate, status, number, auditedOrganization }))) as T
      }
      const details = (entry: NonNullable<typeof audit>): AuditDetails => ({
        id: entry.id, title: entry.title, status: entry.status, auditDate: entry.auditDate,
        number: entry.number ?? '', auditedOrganization: entry.auditedOrganization ?? '', auditType: entry.auditType ?? '',
        scope: entry.scope ?? '', description: entry.description ?? '', responsiblePerson: entry.responsiblePerson ?? '',
        notes: entry.notes ?? '', startedOn: entry.startedOn ?? null, plannedCompletionOn: entry.plannedCompletionOn ?? null,
        completedOn: entry.completedOn ?? null, createdAt: entry.createdAt ?? entry.updates.at(-1)?.createdAt ?? null,
        updatedAt: entry.updatedAt ?? entry.updates[0]?.createdAt ?? null, revision: entry.revision ?? entry.id,
      })
      if (auditId && !collection && method === 'GET' && audit) return details(audit) as T
      if (auditId && !collection && (method === 'POST' || method === 'PUT')) {
        const draft = body as unknown as AuditInput
        const closed = ['completed', 'archived', 'cancelled']
        if (!draft.title?.trim() || !draft.auditDate || !['planned', 'in-progress', 'paused', ...closed].includes(draft.status))
          throw new ApiError(400, 'Enter valid audit details and dates.')
        if (method === 'PUT' && !audit) throw new ApiError(404, 'Audit record not found.')
        if (method === 'POST' && audit) throw new ApiError(409, 'Audit already exists.')
        if (method === 'POST' && closed.includes(draft.status)) throw new ApiError(400, 'Enter valid audit details and an open status.')
        if ((closed.includes(draft.status) || audit && closed.includes(audit.status)) &&
          !demoPermission(state, user, orgId, 'audit-lifecycle', true, auditId)) throw new ApiError(403, 'Access forbidden.')
        if (audit && details(audit).revision !== draft.revision) throw new ApiError(409, 'The audit changed. Reload it and retry.')
        const time = now()
        const entry = audit ?? { id: auditId, organizationId: orgId, auditDate: draft.auditDate, title: draft.title,
          status: draft.status, updates: [], createdAt: time }
        if (!audit) (state.organizationAudits ??= []).push(entry)
        if (!audit || entry.status !== draft.status)
          entry.updates.unshift({ id: id(), authorId: user.id, author: user.displayName, createdAt: time,
            status: draft.status, note: '', attachments: [] })
        Object.assign(entry, draft, { updatedAt: time, revision: id() })
        writeState(state)
        return details(entry) as T
      }
      if (method === 'GET' && collection === 'updates' && audit && !itemId) return paginate(audit.updates) as T
      if (method === 'GET' && collection === 'attachments' && audit?.updates.some(update => update.attachments.some(file => file.id === itemId)))
        return dataUrlBlob(state.fileContents[itemId!]) as T

      if (method === 'POST' && collection === 'updates' && auditId && itemId && rawBody instanceof FormData) {
        if (audit?.updates.some(update => update.id === itemId && update.authorId === user.id)) return undefined as T
        const title = String(rawBody.get('title') ?? '').trim()
        const auditDate = String(rawBody.get('auditDate') ?? '')
        const note = String(rawBody.get('note') ?? '').trim()
        const status = rawBody.get('status')
        const files = rawBody.getAll('files')
        if ((status !== 'planned' && status !== 'in-progress' && status !== 'paused' && status !== 'completed' &&
          status !== 'archived' && status !== 'cancelled') || note.length > 4000)
          throw new ApiError(400, 'Invalid audit status or note.')
        if (files.length > 0) throw new ApiError(400, 'Use the encrypted audit repository for new attachments.')
        if (rawBody.has('revision') && (!audit || rawBody.get('revision') !== details(audit).revision))
          throw new ApiError(409, 'The audit changed. Reload it and retry.')
        if (rawBody.has('title') && status === 'archived') throw new ApiError(400, 'Archive an existing audit.')
        if (!audit && !rawBody.has('title')) throw new ApiError(404, 'Audit record not found.')
        if (!audit && (!title || title.length > 160 || !/^\d{4}-\d{2}-\d{2}$/.test(auditDate)))
          throw new ApiError(400, 'Enter a valid audit title and date.')
        if (audit && title) throw new ApiError(409, 'Audit already exists.')
        const entry = audit ?? { id: auditId, organizationId: orgId, title, auditDate, status, updates: [] }
        if (!audit) (state.organizationAudits ??= []).push(entry)
        Object.assign(entry, { status, revision: id(), updatedAt: now() })
        entry.updates.unshift({ id: itemId, authorId: user.id, author: user.displayName, createdAt: now(), status, note, attachments: [] })
        writeState(state)
        return undefined as T
      }
      throw new ApiError(404, 'Audit record not found.')
    }
    if (tail === 'activity' || tail.startsWith('activity/')) {
      const member = state.memberships.find(value => value.organizationId === orgId && value.userId === user.id)
      if (!member || !['Owner', 'Admin'].includes(member.role) || member.customRoleId || user.systemRole === 'Client' ||
          state.deletedOrganizationIds.includes(orgId)) throw new ApiError(403, 'Access forbidden.')
      const retentionDays = Number(org.activityRetentionDays ?? 7)
      const items = retainedActivity(state, orgId, retentionDays).map(row => row.event)
      if (tail === 'activity/export' && method === 'GET' && responseType === 'blob')
        return new Blob([JSON.stringify(items)], { type: 'application/json' }) as T
      if (tail === 'activity' && method === 'GET') {
        const page = Number(url.searchParams.get('page') ?? 1)
        if (!Number.isInteger(page) || page < 1) throw new ApiError(400, 'Invalid activity page.')
        return { retentionDays, page, hasMore: items.length > page * 50, items: items.slice((page - 1) * 50, page * 50) } as T
      }
      if (tail === 'activity/settings' && method === 'PUT') {
        const days = Number(body.retentionDays)
        if (!Number.isInteger(days) || days < 1 || days > 365) throw new ApiError(400, 'Activity retention must be between 1 and 365 days.')
        if (days !== retentionDays) {
          org.activityRetentionDays = days
          writeState(state)
        }
        return { retentionDays: days } as T
      }
    }
    if ((tail === "archive" || tail === "unarchive") && method === "POST") {
      const member = state.memberships.find(m => m.organizationId === orgId && m.userId === user.id)
      if (!member || !["Owner", "Admin"].includes(member.role) || member.customRoleId || user.systemRole === "Client" || state.deletedOrganizationIds.includes(orgId)) throw new ApiError(403, "Access forbidden.")
      org.isArchived = tail === "archive"
      org.archivedAt = org.isArchived ? now() : null
      writeState(state)
      return undefined as T
    }
    const noteMatch = tail.match(/^private-notes(?:\/([^/]+))?$/)
    if (noteMatch) {
      const membership = state.memberships.find(member => member.userId === user.id && member.organizationId === orgId)
      if (!membership || user.systemRole === 'Client' || state.deletedOrganizationIds.includes(orgId)) throw new ApiError(403, 'Access forbidden.')
      state.privateNotes ??= []
      const own = state.privateNotes.filter(note => note.organizationId === orgId && note.userId === user.id)
      const noteId = noteMatch[1], note = own.find(note => note.id === noteId)
      if (method === 'GET' && !noteId) return own.sort(compareDemoOrder) as T
      if (noteId && !note) throw new ApiError(404, 'Note not found.')
      if (method === 'POST' || method === 'PUT') {
        if (typeof body.title !== 'string' || !body.title.trim() || body.title.length > 200 || typeof body.content !== 'string' || body.content.length > 100000) throw new ApiError(400, 'Invalid note.')
        if (note) Object.assign(note, { title: body.title.trim(), content: body.content, updatedAt: now() })
        else { const created = { id: id(), organizationId: orgId, userId: user.id, title: body.title.trim(), content: body.content, updatedAt: now() }; state.privateNotes.push(created); writeState(state); return created as T }
        writeState(state); return note as T
      }
      if (method === 'DELETE' && note) { state.privateNotes = state.privateNotes.filter(item => item !== note); writeState(state); return undefined as T }
    }
    if (tail.startsWith('record-order/')) {
      const resource = tail.slice('record-order/'.length)
      const permission = resource === 'folders' ? 'files' : resource === 'ip-entries' ? 'networks' : resource
      const personal = resource === 'private-notes' && user.systemRole !== 'Client' && state.memberships.some(m => m.userId === user.id && m.organizationId === orgId) && !state.deletedOrganizationIds.includes(orgId)
      if (resource === 'diagram' || (!personal && !demoPermission(state, user, orgId, permission))) throw new ApiError(403, 'Access forbidden.')
      const collection = resource === 'networks' ? 'subnets' : resource === 'warranty' ? 'warranties' : resource
      let records: { entity: Entity; parentId?: string }[]
      if (resource === 'ip-entries') records = state.resources.subnets.filter(x => x.organizationId === orgId).flatMap(subnet => ((subnet.ips ?? []) as Entity[]).map(entity => ({ entity, parentId: subnet.id })))
      else if (resource === 'private-notes') records = (state.privateNotes ?? []).filter(note => note.organizationId === orgId && note.userId === user.id).map(entity => ({ entity }))
      else if (collection in state.resources) records = state.resources[collection as ResourceName].filter(x => x.organizationId === orgId).map(entity => ({ entity, parentId: (entity.folderId ?? entity.parentFolderId) as string | undefined }))
      else throw new ApiError(400, 'Unknown record section.')
      records = records.filter(row => (resource !== 'files' || row.entity.mimeType !== NETWORK_PROJECT_MIME) &&
        (personal || demoPermission(state, user, orgId, permission, false, resource === 'ip-entries' ? row.parentId : row.entity.id)))
      if (method === 'GET') {
        const search = (url.searchParams.get('search') ?? '').toLowerCase(), parent = url.searchParams.get('parentId')
        const page = Math.max(1, Number(url.searchParams.get('page') ?? 1)), size = Math.min(200, Math.max(1, Number(url.searchParams.get('pageSize') ?? 200)))
        return records.filter(row => (!parent || row.parentId === parent) && String(row.entity.name ?? row.entity.title ?? row.entity.label ?? row.entity.ip ?? '').toLowerCase().includes(search))
          .sort((a, b) => compareDemoOrder(a.entity, b.entity)).slice((page - 1) * size, page * size).map(row => ({ id: row.entity.id, name: String(row.entity.name ?? row.entity.title ?? row.entity.label ?? row.entity.ip ?? ''), sortIndex: row.entity.sortIndex ?? null,
            canWrite: personal || demoPermission(state, user, orgId, permission, true, resource === 'ip-entries' ? row.parentId : row.entity.id) })) as T
      }
      if (method === 'PATCH') {
        const changes = body.changes as { id: string; sortIndex: number | null }[]
        if (!Array.isArray(changes) || !changes.length || changes.length > 500 || new Set(changes.map(x => x?.id)).size !== changes.length || changes.some(x => !x || !x.id || (x.sortIndex !== null && (!Number.isInteger(x.sortIndex) || x.sortIndex < 1 || x.sortIndex > 1_000_000)))) throw new ApiError(400, 'Invalid record indices.')
        const selected = changes.map(change => ({ change, row: records.find(row => row.entity.id === change.id) }))
        if (selected.some(x => !x.row)) throw new ApiError(400, 'Some records are unavailable in this organization.')
        if (!personal && selected.some(({ row }) => !demoPermission(state, user, orgId, permission, true, resource === 'ip-entries' ? row!.parentId : row!.entity.id))) throw new ApiError(403, 'Access forbidden.')
        for (const { change, row } of selected) row!.entity.sortIndex = change.sortIndex
        writeState(state)
        return changes as T
      }
    }
    if (tail.startsWith("documentation/")) {
      const member = state.memberships.find(m => m.organizationId === orgId && m.userId === user.id)
      if (!member || !["Owner", "Admin"].includes(member.role) || member.customRoleId || user.systemRole === "Client") throw new ApiError(403, "Access forbidden.")
      const keys = [...new Set([...RESOURCES.filter(key => !["dashboard", "settings", "data-transfer", "diagram"].includes(key) && !key.startsWith("audit-")), "private-notes", "locations", "inventory", "services", "stocktakes"])]
      const records = (key: string): Entity[] => {
        if (key === "private-notes" || key === "diagram") return []
        if (key === "locations") return (state.assetLocations ?? []).filter(p => p.organizationId === orgId).map(p => ({ id: p.id, name: p.name }))
        if (key === "stocktakes") return (state.stocktakes ?? []).filter(s => s.org === orgId && s.user === user.id && s.closedAt)
          .map(s => ({ id: s.id, name: s.startedAt.slice(0, 10) + " · " + s.id.slice(0, 8) }))
        if (key === "contracts" || key === "services") return state.resources.contracts.filter(c => c.organizationId === orgId && Boolean(c.service) === (key === "services"))
        if (key === "inventory") return state.resources.inventory.filter(i => i.organizationId === orgId).map(i => ({ id: i.id, name: i.number + " — " + i.name }))
        const resource = key === "networks" ? "subnets" : key === "warranty" ? "warranties" : key
        return (state.resources[resource as ResourceName] ?? []).filter(item => item.organizationId === orgId)
      }
      if (tail === "documentation/options") return { sections: keys.map(key => ({ key, count: records(key).length,
        defaultSelected: ["assets", "services", "locations", "inventory", "networks", "licenses", "contacts", "contracts", "knowledge", "warranty", "files"].includes(key) && !(org.hiddenModules as string[] | undefined)?.includes(key === "services" ? "contracts" : key === "locations" ? "assets" : key) && records(key).length > 0 })) } as T
      if (tail.startsWith("documentation/items/")) {
        const key = decodeURIComponent(tail.slice("documentation/items/".length))
        const search = (url.searchParams.get("search") ?? "").toLowerCase()
        const page = Number(url.searchParams.get("page") ?? "1")
        return records(key).sort(compareDemoOrder).map(item => ({ id: item.id, name: String(item.name ?? item.title ?? "") })).filter(item => item.name.toLowerCase().includes(search))
          .slice((page - 1) * 200, page * 200) as T
      }
      throw new ApiError(501, "Connect the API to generate documentation PDFs. The demo supports selection and review only.")
    }
    if (tail === "customization") {
      const member = state.memberships.find(m => m.organizationId === orgId && m.userId === user.id)
      if (!member) throw new ApiError(403, "Access forbidden.")
      if (method === "GET") return { hiddenModules: org.hiddenModules ?? [] } as T
      if (method === "PUT") {
        if (!["Owner", "Admin"].includes(member.role)) throw new ApiError(403, "Access forbidden.")
        org.hiddenModules = body.hiddenModules
        writeState(state)
        return undefined as T
      }
    }
    if (!tail && method === "GET") return org as T
    if (!tail && method === "PUT") {
      Object.assign(org, body)
      writeState(state)
      return undefined as T
    }
    if (!tail && method === "DELETE") {
      if (!state.deletedOrganizationIds.includes(orgId))
        state.deletedOrganizationIds.push(orgId)
      writeState(state)
      return undefined as T
    }
    if (tail === "restore" && method === "POST") {
      state.deletedOrganizationIds = state.deletedOrganizationIds.filter(
        (value) => value !== orgId,
      )
      writeState(state)
      return undefined as T
    }
    if (tail === "member-candidates" && method === "GET") {
      const current = state.memberships.find(m => m.userId === user.id && m.organizationId === orgId)
      if (!current || !["Owner", "Admin"].includes(current.role) || org.isArchived || state.deletedOrganizationIds.includes(orgId))
        throw new ApiError(403, "Access forbidden.")
      const existing = new Set(state.memberships.filter(m => m.organizationId === orgId).map(m => m.userId))
      return state.users.filter(u => !u.isBlocked && u.systemRole !== "Client" && !existing.has(u.id))
        .map(u => ({ userId: u.id, displayName: u.displayName, email: u.email }))
        .sort((a, b) => a.displayName.localeCompare(b.displayName)) as T
    }
    if (tail === "members" && method === "GET")
      return state.memberships
        .filter((m) => m.organizationId === orgId)
        .map((m) => memberDto(state, m)) as T
    if (tail === "members" && method === "POST") {
      const invited = state.users.find(
        (item) => item.email.toLowerCase() === String(body.email).toLowerCase(),
      )
      if (!invited || invited.isBlocked || invited.systemRole === "Client")
        throw new ApiError(400, "This account cannot be added to the organization.")
      if (state.memberships.some(m => m.organizationId === orgId && m.userId === invited.id))
        throw new ApiError(409, "This user is already a member of the organization.")
      const membership = {
        userId: invited.id,
        organizationId: orgId,
        role: body.role,
        customRoleId: body.customRoleId,
      } as Membership
      state.memberships.push(membership)
      writeState(state)
      return memberDto(state, membership) as T
    }
    const memberMatch = tail.match(/^members\/([^/]+)(?:\/role)?$/)
    if (memberMatch && method === "DELETE") {
      state.memberships = state.memberships.filter(
        (m) => !(m.organizationId === orgId && m.userId === memberMatch[1]),
      )
      writeState(state)
      return undefined as T
    }
    if (memberMatch && method === "PUT") {
      const membership = state.memberships.find(
        (m) => m.organizationId === orgId && m.userId === memberMatch[1],
      )
      if (!membership) throw new ApiError(404, "Member not found.")
      membership.role = (body.role as Membership["role"])
      membership.customRoleId = (body.customRoleId as string | undefined)
      writeState(state)
      return undefined as T
    }
    if (tail === "permissions" && method === "GET") {
      const membership = state.memberships.find(
        (m) => m.organizationId === orgId && m.userId === user.id,
      )
      if (!membership)
        throw new ApiError(403, "You do not have access to this organization.")
      const custom = membership.customRoleId
        ? state.roles.find((role) => role.id === membership.customRoleId)
        : undefined
      return {
        roleName: custom?.name ?? membership.role,
        canManageRoles: user.systemRole !== "Client" && !membership.customRoleId && ["Owner", "Admin"].includes(membership.role),
        hiddenModules: org.hiddenModules ?? [],
        permissions:
          custom?.permissions ?? (user.systemRole === "Client" ? [] : allPermissions(membership.role !== "ReadOnly", ["Owner", "Admin"].includes(membership.role))),
      } as T
    }
    if (tail === "roles" && method === "GET")
      return state.roles.filter((role) => role.organizationId === orgId) as T
    if (tail === "roles" && method === "POST") {
      const created = { ...body, id: id(), organizationId: orgId } as Entity
      state.roles.push(created)
      writeState(state)
      return created as T
    }
    const roleMatch = tail.match(/^roles\/([^/]+)(?:\/copy)?$/)
    if (roleMatch && tail.endsWith("/copy") && method === "POST") {
      const source = state.roles.find((role) => role.id === roleMatch[1])
      if (!source) throw new ApiError(404, "Role not found.")
      for (const targetOrgId of body.organizationIds as string[])
        state.roles.push({
          ...structuredClone(source),
          id: id(),
          organizationId: targetOrgId,
        })
      writeState(state)
      return undefined as T
    }
    if (roleMatch && method === "PUT") {
      const role = state.roles.find((item) => item.id === roleMatch[1])
      if (!role) throw new ApiError(404, "Role not found.")
      Object.assign(role, body)
      writeState(state)
      return undefined as T
    }
    if (roleMatch && method === "DELETE") {
      state.roles = state.roles.filter((item) => item.id !== roleMatch[1])
      writeState(state)
      return undefined as T
    }
    const resourceMatch = tail.match(/^role-resources\/(.+)$/)
    if (resourceMatch && method === "GET") {
      const requested = resourceMatch[1]!
      const collection = (
        requested === "networks"
          ? "subnets"
          : requested === "warranty"
            ? "warranties"
            : requested
      ) as ResourceName
      return state.resources[collection]
        .filter((item) => item.organizationId === orgId)
        .map((item) => ({ id: item.id, name: item.name ?? item.title })) as T
    }
    if (tail === "clients" && method === "POST") {
      const client = {
        id: id(),
        email: String(body.email),
        password: String(body.password),
        displayName: String(body.displayName),
        systemRole: "Client",
        isBlocked: false,
        createdAt: now(),
      } as DemoUser
      state.users.push(client)
      state.memberships.push({
        userId: client.id,
        supportCard: body.supportCard as Membership['supportCard'],
        organizationId: orgId,
        role: "ReadOnly",
      })
      writeState(state)
      return publicUser(client) as T
    }
    const clientPermissions = tail.match(/^clients\/([^/]+)\/permissions$/)
    if (clientPermissions && method === "GET") {
      const membership = state.memberships.find(
        (m) => m.organizationId === orgId && m.userId === clientPermissions[1],
      )
      const custom = state.roles.find(
        (role) => role.id === membership?.customRoleId,
      )
      return (custom?.permissions ?? []) as T
    }
    if (clientPermissions && method === "PUT") {
      if (Array.isArray(body.permissions) && body.permissions.some(p => ['incidents', 'tasks'].includes(p.resource) && p.canWrite))
        throw new ApiError(400, 'Client boards are read-only.')
      const created = { ...body, id: id(), organizationId: orgId } as Entity
      state.roles.push(created)
      const membership = state.memberships.find(
        (m) => m.organizationId === orgId && m.userId === clientPermissions[1],
      )
      if (membership) membership.customRoleId = created.id
      writeState(state)
      return undefined as T
    }
  }

  if (route === "/workspace-overview" && method === "GET") {
    if (user.systemRole === 'Client') return [] as T
    const entries = []
    for (const org of state.organizations) {
      if (org.isArchived || !demoPermission(state, user, org.id, 'dashboard')) continue
      const visible = (resource: string, item: { id: string; organizationId?: string }) =>
        item.organizationId === org.id && !(org.hiddenModules as string[] | undefined)?.includes(resource) &&
        demoPermission(state, user, org.id, resource, false, item.id)
      for (const view of ['tasks', 'incidents', 'plans', 'licenses', 'warranty'] as const) {
        for (const item of state.resources[view === 'warranty' ? 'warranties' : view]) {
          if (!visible(view, item)) continue
          if (view === 'tasks' && item.status === 'done' ||
              view === 'incidents' && !['open', 'investigating'].includes(String(item.status)) ||
              view === 'plans' && !['planned', 'in-progress'].includes(String(item.status)) ||
              view === 'licenses' && item.status === 'inactive') continue
          entries.push({ organizationId: org.id, id: item.id, view, title: item.title ?? item.name,
            date: item.dueDate ?? item.targetDate ?? item.expiryDate ?? item.warrantyEndDate ?? null,
            status: view === 'incidents' ? item.severity : item.status })
        }
      }
      for (const item of state.resources.contracts) {
        if (!visible('contracts', item) || item.status === 'draft') continue
        const service = item.service as { noticeDate?: string; renewalDate?: string; scheduled?: boolean } | undefined
        for (const [status, date] of [['Cancellation deadline', service?.noticeDate], ['Renewal date', service?.renewalDate],
          ['Expiry', service?.scheduled ? null : item.endDate]]) {
          if (date) entries.push({ organizationId: org.id, id: item.id, view: 'contracts', title: item.name, date, status })
        }
      }
      if (demoPermission(state, user, org.id, 'audit-history')) {
        for (const audit of state.organizationAudits ?? []) {
          if (visible('audit-history', audit) && ['planned', 'in-progress'].includes(audit.status))
            entries.push({ organizationId: org.id, id: audit.id, view: 'audits', title: audit.title,
              date: audit.plannedCompletionOn ?? audit.auditDate, status: audit.status })
        }
      }
    }
    return entries as T
  }

  if (route === "/dashboard-layout") {
    const orgId = organizationId(url)
    if (!demoPermission(state, user, orgId, 'dashboard')) throw new ApiError(403, 'Access forbidden.')
    const key = `${user.id}:${orgId}`
    if (method === "GET") return (state.dashboards[key] ?? null) as T
    if (method === "PUT") state.dashboards[key] = body
    if (method === "DELETE") delete state.dashboards[key]
    writeState(state)
    return undefined as T
  }
  const operationOrg = /^\/operations\/([^/]+)\/records\/recent$/.exec(route)?.[1]
  if (method === 'GET' && operationOrg) {
    const orgId = decodeURIComponent(operationOrg)
    if (!demoPermission(state, user, orgId, 'operations')) throw new ApiError(403, 'Access forbidden.')
    return { items: [] } as T
  }
  if (route === "/files/folders" && method === "GET") {
    const orgId = organizationId(url)
    const parentFolderId = url.searchParams.get("parentFolderId") ?? undefined
    return (state.resources.folders ?? []).filter(
      (item) =>
        item.organizationId === orgId && item.parentFolderId === parentFolderId,
    ) as T
  }
  if (route === "/files/folders" && method === "POST") {
    const created = {
      id: id(),
      organizationId: organizationId(url),
      name: body.name,
      parentFolderId: body.parentFolderId,
      createdAt: now(),
    } as Entity
    state.resources.folders.push(created)
    writeState(state)
    return created as T
  }
  if (route === "/files" && method === "GET") {
    const orgId = organizationId(url)
    const folderId = url.searchParams.get("folderId") ?? undefined
    const assetId = url.searchParams.get("assetId")
    const networkProjects = url.searchParams.get("networkProjects") === "true"
    if (assetId && (folderId || networkProjects)) throw new ApiError(400, "Invalid asset selection.")
    const files = state.resources.files.filter(item => item.organizationId === orgId && demoPermission(state, user, orgId, 'files', false, item.id))
    if (!files.length && !demoPermission(state, user, orgId, 'files')) throw new ApiError(403, "Access forbidden.")
    const visible = readableAssetIds(state, user, orgId)
    if (assetId && !visible.has(assetId)) throw new ApiError(404, "Asset not found")
    return files.filter(item => {
      if (networkProjects) return item.mimeType === NETWORK_PROJECT_MIME
      if (item.mimeType === NETWORK_PROJECT_MIME) return false
      return assetId ? Array.isArray(item.assetIds) && item.assetIds.includes(assetId) : item.folderId === folderId
    }).map(item => withVisibleLinks(item, visible)) as T
  }
  const folderMatch = route.match(/^\/files\/folders\/([^/]+)(?:\/(move))?$/)
  if (folderMatch) {
    const folder = state.resources.folders.find(
      (item) => item.id === folderMatch[1],
    )
    if (method === "DELETE")
      state.resources.folders = state.resources.folders.filter(
        (item) => item.id !== folderMatch[1],
      )
    else if (folder) {
      if (folderMatch[2]) folder.parentFolderId = body.newParentFolderId
      else folder.name = body.name
    }
    writeState(state)
    return undefined as T
  }
  const fileMatch = route.match(
    /^\/files\/([^/]+)(?:\/(content|download|move|assets))?$/,
  )
  if (fileMatch) {
    const fileId = fileMatch[1]!
    const file = state.resources.files.find((item) => item.id === fileId)
    if (!file || !demoPermission(state, user, String(file.organizationId), 'files', false, fileId))
      throw new ApiError(404, "File not found.")
    if (
      (fileMatch[2] === "content" || fileMatch[2] === "download") &&
      responseType === "blob"
    )
      return dataUrlBlob(state.fileContents[fileId]) as T
    if (!demoPermission(state, user, String(file.organizationId), 'files', true, fileId))
      throw new ApiError(403, "Access forbidden.")
    if (fileMatch[2] === "assets" && method === "PATCH") {
      if (file.mimeType === NETWORK_PROJECT_MIME) throw new ApiError(404, "File not found.")
      file.assetIds = mergeAssetIds(body.assetIds, file.assetIds, readableAssetIds(state, user, String(file.organizationId)))
      writeState(state)
      return undefined as T
    }
    if (file.mimeType === NETWORK_PROJECT_MIME && method === "PATCH") {
      if (fileMatch[2] === "move") throw new ApiError(400, "Network projects are stored in the network project library.")
      validateNetworkProjectName(String(body.name ?? "").trim())
    }
    if (method === "DELETE") {
      state.resources.files = state.resources.files.filter(
        (item) => item.id !== fileId,
      )
      delete state.fileContents[fileId]
    } else if (file) {
      if (fileMatch[2] === "move") file.folderId = body.newFolderId
      else file.name = body.name
    }
    writeState(state)
    return undefined as T
  }

  const photo = route.match(/^\/(tasks|incidents|assets)\/([^/]+)\/photos\/([^/]+)$/)
  if (photo && method === 'GET') {
    const resource = photo[1] as 'tasks' | 'incidents' | 'assets'
    const task = state.resources[resource].find(t => t.id === photo[2])
    const mine = resource !== 'assets' && task && user.systemRole === 'Client' && task.createdByUserId === user.id &&
      state.memberships.some(m => m.userId === user.id && m.organizationId === task.organizationId) &&
      !state.deletedOrganizationIds.includes(String(task.organizationId)) &&
      state.organizations.some(o => o.id === task.organizationId && !o.isArchived)
    const data = state.fileContents['photo:' + photo[2] + ':' + photo[3]]
    if (!task || !data || !Array.isArray(task.photoIds) || !task.photoIds.includes(photo[3]) || (!mine && !demoPermission(state, user, String(task.organizationId), resource, false, task.id)))
      throw new ApiError(404, 'Unknown photo')
    return dataUrlBlob(data) as T
  }
  const taskStatus = route.match(/^\/tasks\/([^/]+)\/status$/)
  if (taskStatus && method === 'PATCH') {
    const task = state.resources.tasks.find(task => task.id === taskStatus[1])
    if (!task || !demoPermission(state, user, String(task.organizationId), 'tasks', false, task.id)) throw new ApiError(404, 'Task not found.')
    if (!demoPermission(state, user, String(task.organizationId), 'tasks', true, task.id)) throw new ApiError(403, 'Access forbidden.')
    if (!['todo', 'in-progress', 'done'].includes(String(body.status))) throw new ApiError(400, 'Invalid status.')
    if (body.status !== 'todo' && state.users.some(u => u.id === task.createdByUserId && u.systemRole === 'Client')) task.clientEditLocked = true
    task.status = body.status
    writeState(state)
    return { status: task.status } as T
  }
  if (route === '/passwords' || route.startsWith('/passwords/'))
    return demoPasswordVault(state, user, method, url, body) as T
  if (route === '/subnets/sync-assets' && method === 'POST') {
    const orgId = organizationId(url)
    if (!demoPermission(state, user, orgId, 'assets') || !demoPermission(state, user, orgId, 'networks')) throw new ApiError(403, 'Access forbidden.')
    const subnets = state.resources.subnets.filter(x => x.organizationId === orgId && demoPermission(state, user, orgId, 'networks', false, x.id))
    if (!subnets.some(x => demoPermission(state, user, orgId, 'networks', true, x.id))) throw new ApiError(403, 'Access forbidden.')
    const result: NetworkSyncResult = { added: 0, updated: 0, unchanged: 0, skipped: 0, issueCount: 0, issues: [], reservations: [] }
    const issue = (entity: Entity, reason: string, subnet = false) => { result.issueCount++; if (result.issues.length < 50) result.issues.push({ assetId: subnet ? null : entity.id, name: String(entity.name ?? ''), ip: String(subnet ? entity.cidr : entity.ip ?? ''), reason }) }
    const ranges = subnets.flatMap(subnet => {
      const [ip, mask, extra] = String(subnet.cidr ?? '').split('/'), address = demoAddress(ip ?? ''), prefix = Number(mask)
      if (!address || mask === undefined || !/^\d+$/.test(mask) || extra !== undefined || prefix < 0 || prefix > address.bits) { issue(subnet, 'invalid-subnet', true); return [] }
      return [{ subnet, address, prefix }]
    })
    const entries = subnets.flatMap(subnet => ((subnet.ips ?? []) as Entity[]).map(entry => ({ subnet, entry })))
    const addressKey = (value: unknown) => { const address = demoAddress(String(value ?? '')); return address ? address.bits + ':' + address.value : '' }
    const plans = state.resources.assets.filter(x => x.organizationId === orgId && demoPermission(state, user, orgId, 'assets', false, x.id)).flatMap(asset => {
      const manual = entries.filter(x => x.entry.assetId === asset.id && !x.entry.isAutoManaged)
      if (manual.some(x => x.entry.status !== 'reserved' || addressKey(x.entry.ip) !== addressKey(asset.ip))) { result.unchanged++; return [] }
      const address = demoAddress(String(asset.ip ?? ''))
      if (!address) { result.skipped++; issue(asset, 'invalid-address'); return [] }
      const matches = ranges.filter(range => range.address.bits === address.bits && range.address.value >> BigInt(address.bits - range.prefix) === address.value >> BigInt(address.bits - range.prefix)).sort((a, b) => b.prefix - a.prefix)
      const reason = !matches.length ? 'no-subnet' : matches.length > 1 && matches[0]!.prefix === matches[1]!.prefix ? 'ambiguous-subnet' : null
      if (reason) { result.skipped++; issue(asset, reason); return [] }
      const target = matches[0]!.subnet, existing = entries.find(x => x.entry.assetId === asset.id && x.entry.isAutoManaged)
      if (manual.some(x => x.subnet.id !== target.id)) { result.unchanged++; return [] }
      if (!demoPermission(state, user, orgId, 'networks', true, target.id) || (existing && !demoPermission(state, user, orgId, 'networks', true, existing.subnet.id))) { result.skipped++; issue(asset, 'write-denied'); return [] }
      return [{ asset, target, existing, key: addressKey(asset.ip) }]
    })
    const rejected = new Map<string, string>()
    for (const plan of plans) if (plans.filter(x => x.target.id === plan.target.id && x.key === plan.key).length > 1) rejected.set(plan.asset.id, 'duplicate-asset-address')
    const pending = new Set(Array.isArray(body.confirmations) ? body.confirmations : [])
    const replacements = new Map<string, Entity>()
    for (const { asset, target, key, existing } of plans) {
      if (rejected.has(asset.id)) continue
      const rows = entries.filter(x => x.subnet.id === target.id && addressKey(x.entry.ip) === key)
      if (rows.length !== 1) continue
      const entry = rows[0]!.entry
      if (entry.isAutoManaged || (entry.assetId && entry.assetId !== asset.id)) continue
      if (entry.status === 'reserved') {
        const pair = {
          entryId: entry.id, subnetId: target.id, subnetName: String(target.name), cidr: String(target.cidr), ip: String(asset.ip),
          label: String(entry.label ?? ''), plainText: String(entry.plainText ?? ''), notes: String(entry.notes ?? ''),
          assignedAssetId: String(entry.assetId ?? ''), assetId: asset.id, assetName: String(asset.name),
          assetType: String(asset.type ?? ''), location: String(asset.location ?? ''), serial: String(asset.serial ?? ''),
          previousIp: String(existing?.entry.ip ?? ''),
        }
        const confirmation = JSON.stringify(pair)
        if (!pending.delete(confirmation)) {
          result.reservations.push({ ...pair, confirmation })
          continue
        }
      } else if (entry.status !== 'free' || entry.assetId || [entry.label, entry.notes, entry.plainText].some(value => String(value ?? '').trim())) continue
      replacements.set(asset.id, entry)
    }
    if (pending.size) throw new ApiError(409, 'Reservation or asset changed. Run synchronization again.')
    let changed: boolean
    do {
      changed = false
      for (const plan of plans.filter(x => !rejected.has(x.asset.id))) {
        const conflict = entries.find(x => {
          if (x.entry === replacements.get(plan.asset.id) || x.subnet.id !== plan.target.id || addressKey(x.entry.ip) !== plan.key || x.entry.id === plan.existing?.entry.id) return false
          const move = x.entry.isAutoManaged && plans.find(other => other.asset.id === x.entry.assetId && !rejected.has(other.asset.id) && (other.target.id !== x.subnet.id || other.key !== addressKey(x.entry.ip)))
          return !move
        })
        if (conflict) { rejected.set(plan.asset.id, conflict.entry.isAutoManaged ? 'address-conflict' : 'manual-address-conflict'); changed = true }
      }
    } while (changed)
    for (const plan of plans) {
      const reason = rejected.get(plan.asset.id)
      if (reason) { result.skipped++; issue(plan.asset, reason); continue }
      const replacement = replacements.get(plan.asset.id)
      if (replacement && !plan.existing) {
        Object.assign(replacement, { ip: plan.asset.ip, label: plan.asset.name, assetId: plan.asset.id, status: 'used', isAutoManaged: true, notes: '', plainText: '' })
        result.updated++
        continue
      }
      if (replacement) plan.target.ips = (plan.target.ips as Entity[]).filter(x => x !== replacement)
      if (plan.existing) {
        const { entry, subnet } = plan.existing
        if (subnet.id === plan.target.id && addressKey(entry.ip) === plan.key && entry.label === plan.asset.name && entry.status === 'used') { result.unchanged++; continue }
        if (subnet.id !== plan.target.id) { subnet.ips = (subnet.ips as Entity[]).filter(x => x.id !== entry.id); (plan.target.ips as Entity[]).push(entry) }
        Object.assign(entry, { ip: plan.asset.ip, label: plan.asset.name, status: 'used' }); result.updated++
      } else { (plan.target.ips as Entity[]).push({ id: id(), ip: plan.asset.ip, label: plan.asset.name, assetId: plan.asset.id, status: 'used', isAutoManaged: true, notes: '', plainText: '' }); result.added++ }
    }
    writeState(state)
    return result as T
  }
  const reservationMatch = route.match(/^\/subnets\/([^/]+)\/ips\/reserve$/)
  if (reservationMatch && method === 'POST') {
    const subnet = state.resources.subnets.find(item => item.id === reservationMatch[1])
    if (!subnet || !demoPermission(state, user, String(subnet.organizationId), 'networks', false, subnet.id))
      throw new ApiError(404, 'Subnet not found.')
    if (!demoPermission(state, user, String(subnet.organizationId), 'networks', true, subnet.id))
      throw new ApiError(403, 'Access forbidden.')
    if (!Array.isArray(body.targets) || body.targets.length < 1 || body.targets.length > 256)
      throw new ApiError(400, 'Select between 1 and 256 IP addresses.')
    const description = String(body.description ?? '').trim()
    if (description.length > 100000) throw new ApiError(400, 'The reservation description is too long.')
    const range = parseIpRange(String(subnet.cidr ?? ''))
    if (!range) throw new ApiError(400, 'Enter a valid IPv4 or IPv6 CIDR.')

    const entries = (subnet.ips ?? []) as Entity[]
    const seen = new Set<bigint>()
    const replacements = new Map<string, Entity>()
    const additions: Entity[] = []
    const reserved = body.targets.map((target) => {
      const offset = typeof target?.ip === 'string' ? rangeOffset(range, target.ip) : undefined
      if (offset === undefined || subnetAddressKind(range, offset)) throw new ApiError(400, 'Select host addresses within this subnet.')
      if (seen.has(offset)) throw new ApiError(400, 'Each IP address may be selected only once.')
      seen.add(offset)
      const matches = entries.filter(entry => rangeOffset(range, String(entry.ip)) === offset)
      const entry = matches[0]
      if (matches.length > 1 || entry?.id !== (target.entryId ?? undefined) ||
          (entry && (entry.status !== 'free' || entry.assetId || entry.isAutoManaged)))
        throw new ApiError(409, 'A selected address is no longer available. No addresses were reserved.')
      const oldNotes = String(entry?.notes ?? '')
      const notes = description ? [oldNotes.trimEnd(), description].filter(Boolean).join('\n\n') : oldNotes
      if (notes.length > 100000) throw new ApiError(400, 'The reservation description and existing notes are too long.')
      const updated = entry ? { ...entry, status: 'reserved', notes } : {
        id: id(), ip: formatIpAddress({ bits: range.bits, value: range.first + offset }), label: '', status: 'reserved', notes,
      }
      if (entry) replacements.set(entry.id, updated)
      else additions.push(updated)
      return updated
    })
    subnet.ips = [...entries.map(entry => replacements.get(entry.id) ?? entry), ...additions]
    writeState(state)
    return reserved as T
  }

  const ipMatch = route.match(/^\/subnets\/([^/]+)\/ips(?:\/([^/]+))?$/)
  if (ipMatch) {
    const subnet = state.resources.subnets.find(
      (item) => item.id === ipMatch[1],
    )
    if (!subnet) throw new ApiError(404, "Subnet not found.")
    const ips = subnet.ips as Entity[]
    if (method === "POST") {
      const created = { ...body, id: id() } as Entity
      ips.push(created)
      writeState(state)
      return created as T
    }
    if (method === "PUT") {
      const entry = ips.find((item) => item.id === ipMatch[2])
      if (entry) Object.assign(entry, body, { isAutoManaged: false })
      writeState(state)
      return undefined as T
    }
    if (method === "DELETE") {
      subnet.ips = ips.filter((item) => item.id !== ipMatch[2])
      writeState(state)
      return undefined as T
    }
  }

  function applyAssetLocation(org: string, previous?: Record<string, unknown>) {
    if (body.rackUnits != null && (!Number.isInteger(body.rackUnits) || Number(body.rackUnits) < 1 || Number(body.rackUnits) > 100))
      throw new ApiError(400, 'Invalid rack capacity')
    if (previous && !('location' in body) && !('locationId' in body)) return
    const place = state.assetLocations?.find(p => p.organizationId === org && p.id === body.locationId)
    if (body.locationId != null && !place) throw new ApiError(400, 'Invalid location')
    if (!place && body.location && (previous?.locationId || body.location !== previous?.location))
      throw new ApiError(400, 'Invalid location')
    body.location = place?.path ?? body.location ?? ''
    body.originalLocation = previous?.originalLocation ?? (place || previous?.location !== body.location ? previous?.location ?? '' : null)
  }

  if (route === '/assets/hierarchy' && method === 'GET') {
    const org = organizationId(url)
    if (!state.organizations.some(o => o.id === org && !o.isArchived) || !demoPermission(state, user, org, 'assets'))
      throw new ApiError(403, 'Access forbidden.')
    const visible = readableAssetIds(state, user, org)
    return (state.assetRelations ?? []).filter(r => (r.kind === 'rackMount' || r.kind === 'runsOn') &&
      visible.has(r.sourceId) && visible.has(r.targetId)).map(({ sourceId, targetId, kind }) => ({ sourceId, targetId, kind })) as T
  }

  const locationRoute = route.match(/^\/assets\/locations(?:\/([^/]+))?$/)
  if (locationRoute) {
    const org = organizationId(url)
    if (!state.organizations.some(o => o.id === org && !o.isArchived) || !demoPermission(state, user, org, 'assets'))
      throw new ApiError(403, 'Access forbidden.')
    const all = state.assetLocations ??= []
    const places = all.filter(p => p.organizationId === org)
    if (locationRoute[1]) {
      if (!demoPermission(state, user, org, 'assets', true)) throw new ApiError(403, 'Access forbidden.')
      const place = places.find(p => p.id === locationRoute[1])
      if (!place) throw new ApiError(404, 'Unknown location')
      const branch = places.filter(p => p.id === place.id || p.path.startsWith(place.path + ' › '))
      const devices = state.resources.assets.filter(a => a.organizationId === org && branch.some(p => p.id === a.locationId))
      if (method === 'DELETE') {
        if (branch.length > 1 || devices.length) throw new ApiError(409, 'Location in use')
        state.assetLocations = all.filter(p => p !== place)
      } else if (method === 'PUT') {
        const name = String(body.name ?? '').trim()
        if (!name || name.length > 96 || name.includes('›')) throw new ApiError(400, 'Invalid location')
        if (places.some(p => p !== place && p.parentId === place.parentId && p.name === name))
          throw new ApiError(409, 'Duplicate location')
        if (devices.some(a => !demoPermission(state, user, org, 'assets', true, a.id))) throw new ApiError(403, 'Access forbidden.')
        const old = place.path
        const path = old.slice(0, -place.name.length) + name
        place.name = name
        for (const p of branch) p.path = path + p.path.slice(old.length)
        for (const a of devices) a.location = branch.find(p => p.id === a.locationId)!.path
      } else throw new ApiError(405, 'Unsupported method')
      writeState(state)
      return undefined as T
    }
    if (method === 'GET') return places.sort((a, b) => a.path.localeCompare(b.path)) as T
    if (method === 'POST') {
      if (!demoPermission(state, user, org, 'assets', true)) throw new ApiError(403, 'Access forbidden.')
      const parent = places.find(p => p.id === body.parentId)
      const name = String(body.name ?? '').trim()
      if (!name || name.length > 96 || name.includes('›') || (body.parentId != null && !parent) ||
          (parent && parent.path.split(' › ').length >= 5)) throw new ApiError(400, 'Invalid location')
      const path = parent ? parent.path + ' › ' + name : name
      if (places.some(p => p.path === path)) throw new ApiError(409, 'Duplicate location')
      const place = { organizationId: org, id: id(), parentId: parent?.id ?? null, name, path }
      all.push(place)
      writeState(state)
      return place as T
    }
    if (method === 'PATCH') {
      const target = places.find(p => p.id === body.locationId)
      const ids = body.assetIds
      if ((body.locationId != null && !target) || !Array.isArray(ids) || !ids.length || ids.length > 200)
        throw new ApiError(400, 'Invalid move')
      const group = state.resources.assets.filter(a => a.organizationId === org && ids.includes(a.id))
      if (group.length !== ids.length || group.some(a => !demoPermission(state, user, org, 'assets', true, a.id)))
        throw new ApiError(403, 'Access forbidden.')
      const moved = new Set<string>()
      for (const a of group) {
        if ((a.locationId ?? null) === (target?.id ?? null) && (target || !a.location)) continue
        a.originalLocation ??= a.location
        Object.assign(a, { locationId: target?.id ?? null, location: target?.path ?? '', updatedAt: now() })
        moved.add(a.id)
      }
      for (const article of state.resources.knowledge)
        if (article.organizationId === org && article.state !== 'retired' && !article.requiresReview &&
            Array.isArray(article.assetIds) && article.assetIds.some(i => moved.has(i)))
          Object.assign(article, { requiresReview: true, changeToken: id() })
      writeState(state)
      return undefined as T
    }
  }

  const assetHistory = route.match(/^\/assets\/([^/]+)\/history$/)
  if (assetHistory && method === 'GET') {
    const device = state.resources.assets.find(a => a.id === assetHistory[1])
    const org = state.organizations.find(o => o.id === device?.organizationId)
    if (!device || !org || org.isArchived || !demoPermission(state, user, org.id, 'assets', false, device.id))
      throw new ApiError(404, 'Asset not found')
    const page = Number(url.searchParams.get('page') ?? 1)
    if (!Number.isInteger(page) || page < 1) throw new ApiError(400, 'Invalid activity page.')
    const days = Number(org.activityRetentionDays ?? 7)
    const items = retainedActivity(state, org.id, days).filter(({ event }) => event.resource === 'Asset' && event.resourceId === device.id)
    return { page, hasMore: items.length > page * 50, activitySince: new Date(Date.now() - days * 86400000).toISOString(),
      items: items.slice((page - 1) * 50, page * 50).map(({ event, changes }) => ({
        changes: changes ?? [], id: event.id, occurredAt: event.occurredAt, actorName: event.actorName, action: event.action,
        changedFields: event.changedFields ?? [], operationNumber: null, operationStatus: null,
      })) } as T
  }

  const wires = state.networkCables ?? []
  function wired(id:string, port:number, panel?:string) {
    return wires.some(c=>c.sourceId===id && (c.panelId ?? undefined)===panel && c.sourcePort===port ||
      !panel && c.switchId===id && c.switchPort===port)
  }
  function jack(device:Entity, wire:NetworkCable) {
    if (device.id === wire.switchId) return (device.ports as DevicePort[] | undefined)?.[wire.switchPort-1]
    const ports = wire.panelId ? (device.panels as RackPanel[] | undefined)?.find(p=>p.id===wire.panelId)?.ports : device.ports as DevicePort[]
    return ports?.[wire.sourcePort-1]
  }
  function syncJack(device:Entity, wire:NetworkCable, connected:boolean) {
    const port = jack(device,wire)
    if (!port) throw new ApiError(400,'Unknown port')
    port.connected = connected
    device.hardwareVersion = Number(device.hardwareVersion ?? 0)+1
    device.updatedAt = now()
  }
  const wiringRoute = route.match(/^\/assets\/([^/]+)\/wiring(\/route)?$/)
  if (wiringRoute) {
    const target = state.resources.assets.find(a=>a.id===wiringRoute[1])
    if (!target) throw new ApiError(404,'Unknown device')
    const org = String(target.organizationId)
    const visible = readableAssetIds(state,user,org)
    if (!visible.has(target.id)) throw new ApiError(404,'Unknown device')
    const mounts = (state.assetRelations ?? []).filter(m=>m.kind==='rackMount')
    if (method === 'GET') return {
      mounts:mounts.filter(m=>visible.has(m.targetId) && visible.has(m.sourceId)),
      cables:wires.filter(c=>visible.has(c.sourceId) && visible.has(c.switchId)),
    } as T
    if (wiringRoute[2]) {
      const {cable:c,rackId,organizerId} = body as unknown as {cable:NetworkCable; rackId?:string; organizerId?:string}
      if (method!=='PUT' || !c || c.switchId!==target.id || !visible.has(c.sourceId) || !!rackId!==!!organizerId)
        throw new ApiError(400,'Invalid route')
      if (!demoPermission(state,user,org,'assets',true,c.sourceId) || (c.id && !demoPermission(state,user,org,'assets',true,c.switchId)))
        throw new ApiError(403,'Access forbidden')
      if (rackId) {
        const owner=state.resources.assets.find(a=>a.id===rackId && a.type==='Rack' && visible.has(a.id))
        if (!owner || !demoPermission(state,user,org,'assets',true,rackId)) throw new ApiError(403,'Access forbidden')
        const locations=mounts.filter(m=>m.targetId===c.switchId || m.targetId===c.sourceId).map(m=>m.sourceId)
        if (c.panelId) locations.push(c.sourceId)
        if (!locations.includes(rackId) && !state.resources.assets.some(a=>visible.has(a.id) && locations.includes(a.id) && owner.rackSet && a.rackSet===owner.rackSet))
          throw new ApiError(400,'Invalid rack')
        if (!(owner.panels as RackPanel[])?.some(p=>p.organizer && p.id===organizerId)) throw new ApiError(409,'Unknown organizer')
      }
      const stored=c.id ? wires.find(w=>w.id===c.id && w.sourceId===c.sourceId && w.switchId===c.switchId &&
          w.sourcePort===c.sourcePort && w.panelId===c.panelId) :
        mounts.find(m=>m.sourceId===c.sourceId && m.targetId===c.switchId)?.patchCords?.find(p=>p.panelId===c.panelId && p.panelPort===c.sourcePort)
      if (!stored || stored.switchPort!==c.switchPort || stored.color!==c.color || stored.organizerId!==c.organizerId)
        throw new ApiError(409,'Cable changed')
      stored.organizerId=organizerId
      writeState(state)
      return undefined as T
    }
    const input = body as unknown as NetworkCable
    const {sourceId,panelId,sourcePort,switchId,switchPort,color} = input
    const source = state.resources.assets.find(a=>a.id===sourceId && a.organizationId===org)
    if (!source || !visible.has(source.id)) throw new ApiError(404,'Unknown device')
    if (![source,target].every(a=>demoPermission(state,user,org,'assets',true,a.id))) throw new ApiError(403,'Access forbidden')
    if (method!=='PUT' || sourceId===switchId || switchId!==target.id || target.type!=='Switch' ||
        (source.type==='Rack')!==!!panelId || ![sourcePort,switchPort,color].every(Number.isInteger) ||
        color<0 || color>7 || !jack(source,input) || !jack(target,input)) throw new ApiError(400,'Invalid connection')
    if (input.id) {
      const index = wires.findIndex(c=>c.id===input.id && c.sourceId===sourceId && c.switchId===switchId &&
        c.sourcePort===sourcePort && c.switchPort===switchPort && c.panelId===panelId && c.color===color)
      if (index<0) throw new ApiError(404,'Unknown cable')
      wires.splice(index,1)
    } else {
      if (wired(sourceId,sourcePort,panelId ?? undefined) || wired(switchId,switchPort) ||
        mounts.some(m=>m.patchCords?.some(c=>m.targetId===switchId && c.switchPort===switchPort ||
          m.targetId===sourceId && c.switchPort===sourcePort ||
          m.sourceId===sourceId && c.panelId===panelId && c.panelPort===sourcePort))) throw new ApiError(409,'Occupied')
      wires.push({id:id(),sourceId,panelId,sourcePort,switchId,switchPort,color})
    }
    state.networkCables=wires
    syncJack(source,input,!input.id)
    syncJack(target,input,!input.id)
    writeState(state)
    return undefined as T
  }
  const positionRoute = route.match(/^\/assets\/([^/]+)\/relations\/([^/]+)\/position$/)
  const assetPhotos = route.match(/^\/assets\/([^/]+)\/photos$/)
  if (method === 'PUT' && assetPhotos) {
    const asset = state.resources.assets.find(a => a.id === assetPhotos[1])
    if (!asset) throw new ApiError(404, 'Unknown asset')
    if (!demoPermission(state,user,String(asset.organizationId),'assets',true,asset.id)) throw new ApiError(403, 'Access forbidden')
    if (!Array.isArray(body) || !body.length || body.length > 10) throw new ApiError(400, 'Invalid photos')
    saveTaskPhotos(state, asset, { photoChanges: body })
    asset.updatedAt = now()
    writeState(state)
    return undefined as T
  }
  const disconnectRoute = route.match(/^\/assets\/([^/]+)\/disconnect-ports$/)
  const patchRoute = route.match(/^\/assets\/([^/]+)\/relations\/([^/]+)\/patch-cord$/)
  const hardwareRoute = route.match(/^\/assets\/([^/]+)\/hardware$/)
  if (method === 'PUT' && (hardwareRoute || positionRoute || patchRoute || disconnectRoute)) {
    const device = state.resources.assets.find(a => a.id === (positionRoute ?? patchRoute ?? disconnectRoute ?? hardwareRoute)![1])
    if (!device) throw new ApiError(404, 'Unknown device')
    const org = String(device.organizationId)
    if (!demoPermission(state,user,org,'assets',true,device.id)) throw new ApiError(403, 'Access forbidden')
    const mounts = (state.assetRelations ?? []).filter(r => r.sourceId === device.id && r.kind === 'rackMount')
    const panels = (device.panels ?? []) as RackPanel[]
    const fits = (u: number, h: number) => Number.isInteger(u) && Number.isInteger(h) && u >= 1 && h >= 1 && u+h-1 <= Number(device.rackUnits)
    const overlaps = (a:number,h:number,b:number,k:number) => a < b+k && b < a+h
    if (disconnectRoute) {
      const {panelId,mountId,cableCount,rackVersion,switchVersion} = body as unknown as import('./types').DisconnectPortsInput
      if (device.type !== 'Rack' || !!panelId === !!mountId) throw new ApiError(400,'Invalid selection')
      const panel = panels.find(p => p.id === panelId)
      const selected = mounts.filter(m => panel ? m.patchCords?.some(c=>c.panelId===panel.id) : m.id === mountId)
      if (!panel && !selected.length) throw new ApiError(404,'Unknown device')
      const visible = readableAssetIds(state,user,org)
      const changes = selected.map(m => {
        const target = state.resources.assets.find(a=>a.id===m.targetId && a.type!=='Rack')
        if (!target || !visible.has(target.id)) throw new ApiError(404,'Unknown device')
        if (!panel && !demoPermission(state,user,org,'assets',true,target.id)) throw new ApiError(403,'Access forbidden')
        if (!panel && (target.hardwareVersion ?? 0)!==switchVersion) throw new ApiError(409,'Version conflict')
        const cords = (m.patchCords ?? []).filter(c=>!panel || c.panelId===panel.id)
        return {target,m,cords}
      })
      const selectedId = panel ? device.id : selected[0]!.targetId
      const direct = wires.filter(c=>c.sourceId===selectedId && (c.panelId ?? undefined)===panelId || !panel && c.switchId===selectedId)
      if ((device.hardwareVersion ?? 0)!==rackVersion || direct.length + changes.reduce((n,x)=>n+x.cords.length,0)!==cableCount)
        throw new ApiError(409,'Version conflict')
      for (const cable of direct) {
        const peer = state.resources.assets.find(a=>a.id===(cable.sourceId===selectedId ? cable.switchId : cable.sourceId))
        if (!peer || !visible.has(peer.id) || !demoPermission(state,user,org,'assets',true,peer.id)) throw new ApiError(403,'Access forbidden')
        syncJack(peer,cable,false)
      }
      state.networkCables=wires.filter(c=>!direct.includes(c))
      for (const {target,m,cords} of changes) {
        syncPatchPorts(device,target,cords,false)
        m.patchCords = (m.patchCords ?? []).filter(c=>!cords.includes(c))
        if (!panel) for (const port of target.ports as DevicePort[]) port.connected = false
      }
      if (panel) for (const port of panel.ports) port.connected = false
      device.hardwareVersion = rackVersion+1
      device.updatedAt = now()
    } else if (patchRoute) {
      const row = mounts.find(r => r.id === patchRoute[2] && readableAssetIds(state,user,org).has(r.targetId))
      const target = state.resources.assets.find(a => a.id === row?.targetId && a.type === 'Switch')
      if (!row || !target || device.type !== 'Rack') throw new ApiError(404,'Unknown mount')
      const panel = panels.find(p => p.id === body.panelId)
      const {panelPort, switchPort, color} = body as unknown as import('./types').PatchCord
      if (!panel || !Number.isInteger(panelPort) || panelPort < 1 || panelPort > panel.ports.length ||
        !Number.isInteger(switchPort) || switchPort < 1 || switchPort > ((target.ports ?? []) as DevicePort[]).length ||
        !Number.isInteger(color) || color < 0 || color >= 8) throw new ApiError(400,'Invalid patch cord')
      const cords = row.patchCords ??= []
      if (url.searchParams.get('disconnect') === 'true') {
        const index = cords.findIndex(c => c.panelId === panel.id && c.panelPort === panelPort && c.switchPort === switchPort && c.color === color)
        if (index < 0) throw new ApiError(409,'Missing patch cord')
        cords.splice(index,1)
      } else {
        if (wired(device.id,panelPort,panel.id) || wired(target.id,switchPort) || mounts.some(m => m.patchCords?.some(c => c.panelId === panel.id && c.panelPort === panelPort)) ||
          cords.some(c => c.switchPort === switchPort)) throw new ApiError(409,'Occupied')
        cords.push({panelId:panel.id,panelPort,switchPort,color})
      }
      syncPatchPorts(device,target,[{panelId:panel.id,panelPort,switchPort,color}],url.searchParams.get('disconnect') !== 'true')
    } else if (positionRoute) {
      const visible = readableAssetIds(state,user,org)
      const target = state.resources.assets.find(a=>a.id===(body.destinationRackId ?? device.id) && a.organizationId===org)
      if (!target || target.type!=='Rack' || device.type!=='Rack' || !visible.has(target.id)) throw new ApiError(404,'Unknown rack')
      if (!demoPermission(state,user,org,'assets',true,target.id)) throw new ApiError(403,'Access forbidden')
      const panel = body.panel ? panels.find(p=>p.id===positionRoute[2]) : undefined
      const row = body.panel ? undefined : mounts.find(r=>r.id===positionRoute[2] && visible.has(r.targetId))
      if (!row && !panel) throw new ApiError(404,'Unknown mount')
      const u = Number(body.firstUnit), h = Number(body.height)
      const destPanels = (target.panels ?? []) as RackPanel[]
      if (!Number.isInteger(u) || !Number.isInteger(h) || u<1 || h<1 || u+h-1>Number(target.rackUnits) ||
          (target!==device && (!device.rackSet || device.rackSet!==target.rackSet))) throw new ApiError(400,'Invalid destination')
      if ((panel && h!==panel.height) || (row && target!==device && h!==row.height) ||
          state.assetRelations?.some(r=>r.sourceId===target.id && r.kind==='rackMount' && r!==row && overlaps(u,h,r.firstUnit!,r.height!)) ||
          destPanels.some(p=>p!==panel && (panel?.id===p.id || overlaps(u,h,p.firstUnit,p.height)))) throw new ApiError(409,'Occupied')
      if (target!==device) {
        const checkPeer = (peer:string) => {
          if (!visible.has(peer) || !demoPermission(state,user,org,'assets',true,peer)) throw new ApiError(409,'Unavailable peer')
        }
        if (panel) {
          if (destPanels.length>=100) throw new ApiError(409,'Panel limit')
          for (const cable of wires) if (cable.sourceId===device.id && cable.panelId===panel.id) {
            checkPeer(cable.switchId)
            cable.sourceId=target.id
          }
          device.panels=panels.filter(p=>p!==panel)
          target.panels=[...destPanels,panel]
        }
        for (const m of row ? [row] : mounts) {
          m.patchCords=(m.patchCords ?? []).filter(c=>{
            if (panel && c.panelId!==panel.id) return true
            checkPeer(m.targetId)
            wires.push({id:id(),sourceId:panel ? target.id : device.id,panelId:c.panelId,sourcePort:c.panelPort,
              switchId:m.targetId,switchPort:c.switchPort,color:c.color,organizerId:c.organizerId})
            return false
          })
        }
        state.networkCables=wires
      }
      if (panel || target!==device) for (const r of new Set([device,target])) r.hardwareVersion=Number(r.hardwareVersion ?? 0)+1
      if (panel) panel.firstUnit=u
      if (row) Object.assign(row,{sourceId:target.id,firstUnit:u,height:h,face:'both'})
    } else {
      const data = body as unknown as HardwareInput
      const validPorts = (p:DevicePort[]) => Array.isArray(p) && p.length <= 256 && p.every(v => typeof v.description==='string' && v.description.length<=250 && typeof v.connected==='boolean')
      if ((device.hardwareVersion ?? 0) !== data.version) throw new ApiError(409,'Version conflict')
      if (device.type !== 'Switch' && data.managedSwitch || !validPortSize(data.portsPerRow) || !validPortSize(data.portsPerSection) || !validPorts(data.ports) || !Array.isArray(data.panels) ||
          data.panels.length>100 || device.type!=='Rack' && data.panels.length || device.type==='Rack' && (data.ports.length || data.managedSwitch)) throw new ApiError(400,'Invalid hardware')
      if (mounts.some(m => m.patchCords?.some(c => !data.panels.some(p => p.id === c.panelId && p.ports.length >= c.panelPort))) ||
          state.assetRelations?.some(m => m.targetId === device.id && m.patchCords?.some(c => c.switchPort > data.ports.length)))
        throw new ApiError(409,'Disconnect patch cords first')
      if (!data.confirmLoss && (data.ports.length < ((device.ports ?? []) as DevicePort[]).length ||
          panels.some(p=>!data.panels.some(n=>n.id===p.id && n.ports.length>=p.ports.length)))) throw new ApiError(409,'Confirmation required')
      for (const [i,p] of data.panels.entries()) {
        if (!p.id || !p.name?.trim() || p.name.length>120 || !validPortSize(p.portsPerRow) || !validPortSize(p.portsPerSection) || !validPorts(p.ports) ||
            (p.organizer ? p.organizer!==true || p.height!==1 || p.ports.length || p.portsPerRow!=null || p.portsPerSection!=null : !p.ports.length) || !fits(p.firstUnit,p.height)) throw new ApiError(400,'Invalid panel')
        if (mounts.some(r=>overlaps(p.firstUnit,p.height,r.firstUnit!,r.height!)) ||
            data.panels.slice(0,i).some(n=>p.id===n.id || overlaps(p.firstUnit,p.height,n.firstUnit,n.height))) throw new ApiError(409,'Occupied')
      }
      for (const wire of wires.filter(c=>c.sourceId===device.id || c.switchId===device.id)) {
        const port = jack({...device,ports:data.ports,panels:data.panels},wire)
        if (!port) throw new ApiError(409,'Disconnect cables first')
        port.connected=true
      }
      for (const mount of state.assetRelations ?? []) {
        for (const cord of mount.patchCords ?? []) {
          if (mount.targetId === device.id) data.ports[cord.switchPort-1]!.connected = true
          if (mount.sourceId === device.id) data.panels.find(p => p.id === cord.panelId)!.ports[cord.panelPort-1]!.connected = true
        }
      }
      for (const p of data.panels) if (p.organizer && !panels.some(old=>old.organizer && old.id===p.id)) p.id=id()
      Object.assign(device,{portsPerSection:data.portsPerSection ?? null,portsPerRow:data.portsPerRow ?? device.portsPerRow,ports:data.ports,panels:data.panels,managedSwitch:data.managedSwitch,hardwareVersion:data.version+1,updatedAt:now()})
    }
    writeState(state)
    return undefined as T
  }

  const relationRoute = route.match(/^\/assets\/([^/]+)\/relations(?:\/([^/]+))?$/)
  if (relationRoute) {
    const source = state.resources.assets.find(a => a.id === relationRoute[1])
    if (!source) throw new ApiError(404, 'Asset not found')
    const org = String(source.organizationId)
    const visible = readableAssetIds(state, user, org)
    if (!visible.has(source.id)) throw new ApiError(404, 'Asset not found')
    const relations = state.assetRelations ??= []
    if (method === 'GET' && !relationRoute[2]) return relations.filter(link =>
      (link.sourceId === source.id || link.targetId === source.id) && visible.has(link.sourceId) && visible.has(link.targetId)) as T
    if (!demoPermission(state, user, org, 'assets', true, source.id)) throw new ApiError(403, 'Access forbidden.')
    if (method === 'POST' && !relationRoute[2]) {
      const { targetId, kind } = body
      if (typeof targetId !== 'string' || source.id === targetId || !visible.has(targetId) ||
        (kind !== 'runsOn' && kind !== 'dependsOn' && kind !== 'connectsThrough' && kind !== 'rackMount')) throw new ApiError(400, 'Invalid asset relation.')
      if (relations.some(link => link.sourceId === source.id && link.targetId === targetId && link.kind === kind))
        throw new ApiError(409, 'This relation already exists.')
      const link: AssetRelation = { id: id(), sourceId: source.id, targetId, kind }
      if (kind === 'rackMount') {
        const first = Number(body.firstUnit), height = Number(body.height), face = 'both'
        const target = state.resources.assets.find(a => a.id === targetId)
        if (source.type !== 'Rack' || !source.rackUnits || target?.type === 'Rack' || target?.type === 'VirtualMachine' ||
            !Number.isInteger(first) || !Number.isInteger(height) || first < 1 || height < 1 || first + height - 1 > Number(source.rackUnits)) throw new ApiError(400, 'Invalid rack mount')
        if (((source.panels ?? []) as RackPanel[]).some(p => first < p.firstUnit+p.height && p.firstUnit < first+height)) throw new ApiError(409,'Occupied')
        if (relations.some(r => r.kind === kind && (r.targetId === targetId || r.sourceId === source.id &&
            first < r.firstUnit! + r.height! && r.firstUnit! < first + height)))
          throw new ApiError(409, 'Rack mount conflict')
        Object.assign(link, { firstUnit: first, height, face })
      }
      relations.push(link)
      writeState(state)
      return link as T
    }
    const index = relations.findIndex(link => link.id === relationRoute[2] && link.sourceId === source.id && visible.has(link.targetId))
    if (method !== 'DELETE' || index < 0) throw new ApiError(404, 'Relation not found.')
    const link = relations[index]!
    if (link.patchCords?.length) {
      const target = state.resources.assets.find(a => a.id === link.targetId)!
      syncPatchPorts(source,target,link.patchCords,false)
    }
    relations.splice(index, 1)
    writeState(state)
    return undefined as T
  }

  function serviceData(org: string, previous?: Entity) {
    if (!demoPermission(state, user, org, 'contracts', true, previous?.id)) throw new ApiError(403, 'Access forbidden.')
    if (previous?.service && !body.service) throw new ApiError(400, 'Service required')
    const s = body.service as Record<string, string> | undefined
    if (!s) return
    if (previous && (previous.serviceVersion ?? 0) !== (body.serviceVersion ?? 0)) throw new ApiError(409, 'Version conflict')
    if (s.scheduled) {
      if (!s.billing) throw new ApiError(400, 'Missing billing period')
      const old = previous?.service as typeof s | undefined
      const same = old?.scheduled && old.billing === s.billing && old.intervalDays === s.intervalDays && previous?.startDate === body.startDate
      const start = String(body.startDate)
      const lastRenewal = Array.isArray(previous?.renewals) ? previous.renewals.at(-1) : null
      const due = same && !body.confirmRenewal ? String(previous?.endDate)
        : nextServiceDate(start, s.billing, Number(s.intervalDays), body.confirmRenewal && previous ? String(previous.endDate) : lastRenewal?.oldEnd ?? start)
      if (!due) throw new ApiError(400, 'Invalid renewal schedule')
      body.autoRenew = true
      body.endDate = due
      s.renewalDate = due
    }
    if (s.noticeDate && s.noticeDate > String(body.endDate) || s.renewalDate && s.renewalDate > String(body.endDate) ||
        Number(body.value) < 0 || String(body.startDate) > String(body.endDate)) throw new ApiError(400, 'Invalid service')
    for (const [key, resource] of [['assetId', 'assets'], ['passwordId', 'passwords'], ['articleId', 'knowledge'], ['licenseId', 'licenses']] as const)
      if (s[key] && !state.resources[resource].some(r => r.organizationId === org && r.id === s[key] && !r.deletedAt &&
          demoPermission(state, user, org, resource, false, r.id))) throw new ApiError(400, 'Invalid link')
    const log = Array.isArray(previous?.renewals) ? previous.renewals : []
    if (body.confirmRenewal && previous) {
      if (String(body.endDate) <= String(previous.endDate) || s.noticeDate && s.noticeDate <= String(previous.endDate) ||
          s.renewalDate && s.renewalDate <= String(previous.endDate)) throw new ApiError(400, 'Invalid renewal')
      log.push({ at: now(), paidOn: body.paidOn ?? null, oldEnd: previous.endDate, newEnd: body.endDate, oldCost: previous.value,
        newCost: body.value, oldCurrency: previous.currency, newCurrency: body.currency })
    }
    body.renewals = log
    body.serviceVersion = previous ? Number(previous.serviceVersion ?? 0) + 1 : 0
    delete body.paidOn
    delete body.confirmRenewal
  }

  const counting = route.match(/^\/stocktakes(?:\/([^/]+))?$/)
  if (counting) {
    const org = organizationId(url)
    if (!demoPermission(state, user, org, 'assets', true) || !state.organizations.some(o => o.id === org && !o.isArchived))
      throw new ApiError(403, 'Access forbidden.')
    const all = state.stocktakes ??= []
    const mine = all.filter(s => s.org === org && s.user === user.id)
    const visible = readableAssetIds(state, user, org)
    const devices = state.resources.assets.filter(a => visible.has(a.id) && a.type !== 'VirtualMachine')
    const row = (a: Entity, expected: boolean): CountRow => ({
      assetId: a.id, name: String(a.name), locationId: a.locationId as string ?? null, location: String(a.location ?? ''),
      expected, seenAt: null, foundId: null, found: null,
    })
    if (!counting[1] && method === 'GET')
      return mine.map(({ id, startedAt, closedAt }) => ({ id, startedAt, closedAt })) as T
    let sheet = mine.find(s => s.id === counting[1])
    if (!counting[1] && method === 'POST') {
      if (mine.some(s => !s.closedAt)) throw new ApiError(409, 'Active stocktake')
      const ids = body.assetIds
      if (!Array.isArray(ids) || !ids.length || ids.length > 2000) throw new ApiError(400, 'Invalid selection')
      const rows = devices.filter(a => ids.includes(a.id)).map(a => row(a, true))
      if (rows.length !== ids.length) throw new ApiError(400, 'Invalid selection')
      sheet = { org, user: user.id, id: id(), startedAt: now(), closedAt: null, version: 1, rows }
      all.unshift(sheet)
      writeState(state)
    }
    if (!sheet) throw new ApiError(404, 'Not found')
    if (method === 'PATCH') {
      if (sheet.closedAt || sheet.version !== body.version) throw new ApiError(409, 'Conflict')
      if (body.action === 'close') {
        sheet.closedAt = now()
        sheet.closedEarly = sheet.rows.some(r => r.expected && !r.seenAt)
      }
      else {
        const a = devices.find(item => item.id === body.assetId)
        if (!a) throw new ApiError(404, 'Not found')
        const previous = sheet.rows.find(r => r.assetId === a.id)
        if (body.action === 'undo' && previous?.seenAt) {
          if (!previous.expected) sheet.rows = sheet.rows.filter(r => r !== previous)
          else Object.assign(previous, { seenAt: null, foundId: null, found: null })
        } else if (body.action === 'scan') {
          if (previous?.seenAt) return { ...sheet, rows: sheet.rows.filter(r => visible.has(r.assetId)) } as T
          const place = state.assetLocations?.find(p => p.organizationId === org && p.id === body.foundId)
          if ((!previous && sheet.rows.length >= 4000) || (body.foundId && !place)) throw new ApiError(400, 'Invalid scan')
          const next = previous ?? row(a, false)
          Object.assign(next, { seenAt: now(), foundId: place?.id ?? null, found: place?.path ?? null })
          if (!previous) sheet.rows.push(next)
        } else throw new ApiError(400, 'Invalid action')
      }
      sheet.version++
      writeState(state)
    }
    return { ...sheet, rows: sheet.rows.filter(r => visible.has(r.assetId)) } as T
  }
  if (route === '/inventory' || route.startsWith('/inventory/')) return demoInventory(state, user, method, url, body) as T
  if (route === '/knowledge' || route.startsWith('/knowledge/')) return demoArticle(state, user, method, url, body) as T

  const resourceMatch = route.match(
    /^\/(assets|subnets|licenses|contacts|contracts|plans|incidents|projects|tasks|groups|warranties)(?:\/([^/]+))?(?:\/(star|document))?$/,
  )
  if (resourceMatch) {
    const collection = resourceMatch[1]! as ResourceName
    const entityId = resourceMatch[2]
    const action = resourceMatch[3]
    const items = state.resources[collection]
    if (user.systemRole === 'Client' && (collection === 'tasks' || collection === 'incidents') && method !== 'GET') throw new ApiError(403, 'Access forbidden.')
    if (!entityId && method === "GET") {
      const org = organizationId(url)
      const visible = collection === 'plans' ? readableAssetIds(state, user, org) : null
      const result = items
        .filter((item) => item.organizationId === org && (user.systemRole !== "Client" || demoPermission(state, user, org, collection, false, item.id)))
        .map((item) => entityStatus(collection, visible ? withVisibleLinks(item, visible) : item)).sort(compareDemoOrder)
      if (collection === "projects")
        for (const project of result)
          project.taskCount = state.resources.tasks.filter(
            (task) => task.projectId === project.id,
          ).length
      return result as T
    }
    if (!entityId && method === "POST") {
      const defaults =
        collection === "subnets"
          ? { ips: [] }
          : collection === "projects"
            ? { taskCount: 0 }
            : {}
      if (collection === 'plans') body.assetIds = mergeAssetIds(body.assetIds ?? [], [], readableAssetIds(state, user, organizationId(url)))
      if (collection === 'assets') {
        if (body.type === 'PatchPanel') throw new ApiError(400,'Use the rack editor')
        if (!validPortSize(body.portsPerRow) || !validPortSize(body.portsPerSection)) throw new ApiError(400,'Invalid row width')
        body.ports = body.type === 'Rack' ? [] : body.ports ?? Array.from({length:body.type==='Switch'?24:0},()=>({description:'',connected:false}))
        if (!Array.isArray(body.ports) || body.ports.length > 256) throw new ApiError(400,'Invalid port count')
        body.panels = []
        delete body.photoIds
        delete body.photoChanges
        body.hardwareVersion = 0
        applyAssetLocation(organizationId(url))
      }
      if (collection === 'contracts') serviceData(organizationId(url))
      const created = entityStatus(collection, {
        ...defaults,
        ...body,
        id: id(),
        organizationId: organizationId(url),
        updatedAt: now(),
        createdAt: now(),
      })
      if (collection === 'tasks' || collection === 'incidents') {
        delete created.photoIds
        saveTaskPhotos(state, created, body)
      }
      items.push(created)
      writeState(state)
      return created as T
    }
    const item = items.find((value) => value.id === entityId)
    if (collection === 'contracts' && item && !action && method === 'GET') {
      if (!demoPermission(state, user, String(item.organizationId), 'contracts', false, item.id)) throw new ApiError(404, 'Not found')
      return entityStatus(collection, item) as T
    }
    if (!item) throw new ApiError(404, "Demo item not found.")
    if (action === "star" && method === "PATCH") {
      item.starred = !item.starred
      writeState(state)
      return { starred: item.starred } as T
    }
    if (action === "document" && method === "GET" && responseType === "blob")
      return dataUrlBlob(state.fileContents[`document:${entityId}`]) as T
    if (!action && method === "PUT") {
      if (collection === 'plans' && body.assetIds != null)
        body.assetIds = mergeAssetIds(body.assetIds, item.assetIds, readableAssetIds(state, user, String(item.organizationId)))
      if (collection === 'contracts') serviceData(String(item.organizationId), item)
      if (collection === 'assets') {
        if (body.type && body.type !== item.type && wires.some(c=>c.sourceId===item.id || c.switchId===item.id)) throw new ApiError(409,'Disconnect cables first')
        if (body.type && body.type !== item.type && state.assetRelations?.some(m => m.targetId === item.id && m.patchCords?.length))
          throw new ApiError(409,'Disconnect patch cords first')
        for (const key of ['ports','panels','hardwareVersion','managedSwitch','portsPerRow','portsPerSection','photoIds','photoChanges']) delete body[key]
        if (((item.panels ?? []) as RackPanel[]).some(p=>body.type !== 'Rack' || p.firstUnit+p.height-1 > Number(body.rackUnits))) throw new ApiError(409,'Occupied')
        if (state.assetRelations?.some(r => r.kind === 'rackMount' && r.sourceId === item.id &&
            (body.type !== 'Rack' || r.firstUnit! + r.height! - 1 > Number(body.rackUnits)))) throw new ApiError(409, 'Rack mount conflict')
        applyAssetLocation(String(item.organizationId), item)
      }
      if (collection === 'assets' && ['name', 'type', 'ip', 'location', 'locationId', 'serial', 'criticality'].some(key => key in body && body[key] !== item[key])) {
        for (const article of state.resources.knowledge)
          if (article.organizationId === item.organizationId && article.state !== 'retired' && !article.requiresReview &&
              Array.isArray(article.assetIds) && article.assetIds.includes(item.id))
            Object.assign(article, { requiresReview: true, changeToken: id() })
      }
      if (collection === 'tasks' || collection === 'incidents') {
        saveTaskPhotos(state, item, body)
        delete body.createdByUserId
        delete body.clientEditLocked
        delete body.createdByName
        delete body.createdAt
        if (state.users.some(u => u.id === item.createdByUserId && u.systemRole === 'Client')) item.clientEditLocked = true
      }
      Object.assign(item, body, { updatedAt: now() })
      writeState(state)
      return undefined as T
    }
    if (!action && method === "DELETE") {
      if (collection === 'assets') {
        const { plans, incidents, tasks, knowledge, files, warranties, subnets } = state.resources
        const linked = wires.some(c=>c.sourceId===item.id || c.switchId===item.id) || state.assetRelations?.some(link => link.sourceId === item.id || link.targetId === item.id) ||
          [plans, incidents, tasks, knowledge, files, state.resources.inventory].some(records => records.some(record => record.organizationId === item.organizationId &&
            Array.isArray(record.assetIds) && record.assetIds.includes(item.id))) ||
          warranties.some(w => w.organizationId === item.organizationId && w.assetId === item.id) ||
          subnets.some(s => s.organizationId === item.organizationId && Array.isArray(s.ips) && s.ips.some(ip => ip.assetId === item.id))
        if (linked) throw new ApiError(409, 'Asset is still in use.')
      }
      if (collection === 'tasks' || collection === 'incidents' || collection === 'assets') {
        for (const photoId of (item.photoIds ?? []) as string[]) delete state.fileContents['photo:' + item.id + ':' + photoId]
      }
      state.resources[collection] = items.filter(
        (value) => value.id !== entityId,
      )
      if (collection === "projects") {
        for (const task of state.resources.tasks)
          if (task.projectId === entityId) task.projectId = undefined
      }
      writeState(state)
      return undefined as T
    }
  }

  throw new ApiError(
    501,
    `This operation is not available in demo mode: ${method} ${route}`,
  )
}

function demoPasswordVault(state: DemoState, user: DemoUser, method: string, url: URL, body: Record<string, unknown>) {
  const [, , section, entryId, action] = url.pathname.split('/')
  const scoped = !section || section === 'folders' || section === 'import' || (section === 'trash' && !entryId)
  const orgId = scoped ? organizationId(url) : ''
  const cutoff = Date.now() - 7 * 86400000
  const current = state.resources.passwords
  const records = current.filter(item => !item.deletedAt || Date.parse(String(item.deletedAt)) > cutoff)
  if (records.length !== current.length) {
    state.resources.passwords = records
    writeState(state)
  }
  const allFolders = state.passwordFolders ??= []
  const folders = allFolders.filter(folder => folder.organizationId === orgId)
  const entries = records.filter(entry => entry.organizationId === orgId)
  const readable = (entry: Entity) => demoPermission(state, user, String(entry.organizationId), 'passwords', false, entry.id)
  const writable = (entry: Entity) => demoPermission(state, user, String(entry.organizationId), 'passwords', true, entry.id)
  const moduleRead = demoPermission(state, user, orgId, 'passwords')
  const moduleWrite = demoPermission(state, user, orgId, 'passwords', true)
  const forbid = () => { throw new ApiError(403, 'Access forbidden.') }
  const missing = () => { throw new ApiError(404, 'Demo item not found.') }
  const publicEntry = ({ password, ...entry }: Entity) => {
    void password
    return entry
  }
  const key = (name: unknown) => String(name).trim().normalize().toUpperCase()
  const validateFolder = (target: unknown, organization = orgId) => {
    if (target != null && !allFolders.some(folder => folder.id === target && folder.organizationId === organization))
      throw new ApiError(400, 'Invalid password folder destination.')
    return target ?? null
  }
  const findSibling = (items: Entity[], parentId: unknown, name: unknown) =>
    items.find(folder => (folder.parentId ?? null) === parentId && key(folder.name) === key(name))

  if (section === 'folders') {
    if (method === 'GET') {
      if (moduleRead) return folders
      const visible = new Set<string>()
      for (const entry of entries.filter(readable)) {
        let parent = folders.find(folder => folder.id === entry.folderId)
        while (parent && !visible.has(parent.id)) {
          visible.add(parent.id)
          const ancestor = parent.parentId
          parent = folders.find(folder => folder.id === ancestor)
        }
      }
      return folders.filter(folder => visible.has(folder.id))
    }
    if (!moduleWrite) return forbid()
    const folder = folders.find(candidate => candidate.id === entryId)
    if (entryId && !folder) return missing()
    if (method === 'PATCH' && action === 'move' && folder) {
      const destination = validateFolder(body.folderId)
      const visited = new Set<string>()
      for (let ancestor = folders.find(candidate => candidate.id === destination); ancestor; ) {
        if (ancestor.id === folder.id || visited.has(ancestor.id))
          throw new ApiError(400, 'Invalid password folder destination.')
        visited.add(ancestor.id)
        const parent = ancestor.parentId
        ancestor = folders.find(candidate => candidate.id === parent)
      }
      if (findSibling(folders.filter(candidate => candidate.id !== folder.id), destination, folder.name))
        throw new ApiError(409, 'A password folder with this name already exists here.')
      folder.parentId = destination
      writeState(state)
      return folder
    }
    if (method === 'POST' || method === 'PUT') {
      const parentId = folder ? folder.parentId ?? null : validateFolder(body.parentId)
      const name = typeof body.name === 'string' ? body.name.trim() : ''
      if (!name || name.length > 200) throw new ApiError(400, 'Invalid password folder name.')
      if (findSibling(folders.filter(candidate => candidate.id !== entryId), parentId, name))
        throw new ApiError(409, 'A password folder with this name already exists here.')
      const saved = folder ?? { id: id(), organizationId: orgId, parentId, name }
      saved.name = name
      if (!folder) allFolders.push(saved)
      writeState(state)
      return saved
    }
    if (method === 'DELETE' && folder) {
      const destination = validateFolder(url.searchParams.get('destinationId'))
      for (let ancestor = folders.find(candidate => candidate.id === destination); ancestor; ) {
        if (ancestor.id === folder.id) throw new ApiError(400, 'Invalid password folder destination.')
        const parent = ancestor.parentId
        ancestor = folders.find(candidate => candidate.id === parent)
      }
      const contents = entries.filter(entry => entry.folderId === folder.id)
      if (!contents.every(writable)) return forbid()
      for (const entry of contents) entry.folderId = destination
      const siblings = folders.filter(candidate => candidate.id !== folder.id && (candidate.parentId ?? null) === destination)
      for (const child of folders.filter(candidate => candidate.parentId === folder.id)) {
        const original = String(child.name)
        for (let number = 2; findSibling(siblings, destination, child.name); number++) {
          const suffix = ` (${number})`
          child.name = original.slice(0, 200 - suffix.length) + suffix
        }
        child.parentId = destination
        siblings.push(child)
      }
      state.passwordFolders = allFolders.filter(candidate => candidate.id !== folder.id)
      writeState(state)
      return
    }
  }

  if (section === 'trash') {
    if (!entryId && method === 'POST') {
      if (!Array.isArray(body) || !body.length || body.length > 1000 || new Set(body).size !== body.length) throw new ApiError(400, 'Invalid selection')
      const matches = entries.filter(e => !e.deletedAt && body.includes(e.id))
      if (matches.length !== body.length) return missing()
      if (!matches.every(writable)) return forbid()
      const deletedAt = now()
      for (const entry of matches) entry.deletedAt = deletedAt
      writeState(state)
      return
    }
    if (method === 'GET') return entries.filter(entry => entry.deletedAt && readable(entry))
      .sort((a, b) => String(b.deletedAt).localeCompare(String(a.deletedAt))).map(publicEntry)
    if (method === 'POST' && action === 'restore') {
      const entry = records.find(candidate => candidate.id === entryId && candidate.deletedAt && readable(candidate))
      if (!entry) return missing()
      if (!writable(entry)) return forbid()
      entry.deletedAt = null
      entry.updatedAt = now()
      writeState(state)
      return publicEntry(entry)
    }
  }

  if (section === 'import' && method === 'POST') {
    if (!moduleWrite) return forbid()
    if (!Array.isArray(body) || !body.length || body.length > 5000) throw new ApiError(400, 'Invalid password import entries.')
    const pending: Entity[] = []
    const imported = (body as Record<string, unknown>[]).map(row => {
      let parentId = validateFolder(row.folderId)
      if (!Array.isArray(row.folderPath ?? [])) throw new ApiError(400, 'Invalid password folder destination.')
      for (const name of (row.folderPath ?? []) as string[]) {
        let folder = findSibling(folders, parentId, name) ?? findSibling(pending, parentId, name)
        if (!folder) {
          folder = { id: id(), organizationId: orgId, parentId, name }
          pending.push(folder)
        }
        parentId = folder.id
      }
      const matches = entries.filter(entry => !entry.deletedAt && (entry.folderId ?? null) === parentId && key(entry.name) === key(row.name))
      const replacement = matches.find(entry => entry.id === row.replaceId)
      return { row, parentId, matches, replacement }
    })
    const added = new Map<string, number>()
    const group = (parent: unknown, name: unknown) => JSON.stringify([parent, key(name)])
    for (const { row, parentId } of imported) {
      const title = group(parentId, row.name)
      if (!row.replaceId) added.set(title, (added.get(title) ?? 0) + 1)
    }
    const replaced = new Set<string>()
    const conflicts = imported.flatMap(({ row, parentId, matches, replacement }, index) => {
      if (row.replaceId && (!replacement || replacement.updatedAt !== row.expectedUpdatedAt || replaced.has(replacement.id))) return [index]
      if (replacement) replaced.add(replacement.id)
      return (row.expectedTitleCount != null ? matches.length !== row.expectedTitleCount
        : matches.length + (added.get(group(parentId, row.name)) ?? 0) > 1) ? [index] : []
    })
    if (conflicts.length) throw new ApiError(409, 'The vault contains conflicting entries. Review the preview and try again.', { entryIndices: conflicts })
    if (!imported.every(({ replacement }) => !replacement || writable(replacement))) return forbid()
    allFolders.push(...pending)
    const saved = imported.map(({ row, parentId, replacement }) => {
      const entry = replacement ?? { id: id(), organizationId: orgId, category: row.category, tags: [], starred: false, notes: '' }
      Object.assign(entry, { name: row.name, username: row.username, password: row.password, folderId: parentId, strength: 'strong', updatedAt: now() })
      if (!replacement) records.push(entry)
      return publicEntry(entry)
    })
    if (records !== state.resources.passwords) state.resources.passwords = records
    writeState(state)
    return saved
  }

  if (!section && method === 'GET') return entries.filter(entry => !entry.deletedAt && readable(entry)).sort(compareDemoOrder).map(publicEntry)
  if (!section && method === 'POST') {
    if (!moduleWrite) return forbid()
    const entry = { ...body, id: id(), organizationId: orgId, folderId: validateFolder(body.folderId), strength: 'strong', updatedAt: now() }
    state.resources.passwords = [...records, entry]
    writeState(state)
    return publicEntry(entry)
  }

  const entry = records.find(candidate => candidate.id === section && !candidate.deletedAt && readable(candidate))
  if (!entry) return missing()
  if (method === 'GET' && entryId === 'reveal') return String(entry.password ?? '')
  if (!writable(entry)) return forbid()
  if (method === 'PATCH' && entryId === 'star') {
    entry.starred = !entry.starred
    writeState(state)
    return { starred: entry.starred }
  }
  if (method === 'PATCH' && entryId === 'move') {
    const folderId = validateFolder(body.folderId, entry.organizationId)
    if (folderId && folderId !== entry.folderId && !demoPermission(state, user, String(entry.organizationId), 'passwords')) return forbid()
    entry.folderId = folderId
    entry.updatedAt = now()
    writeState(state)
    return publicEntry(entry)
  }
  if (method === 'PUT') {
    const folderId = body.setFolder ? validateFolder(body.folderId, entry.organizationId) : entry.folderId
    if (folderId && folderId !== entry.folderId && !demoPermission(state, user, String(entry.organizationId), 'passwords')) return forbid()
    const { name, username, category, tags, notes, starred, password } = body
    const metadata = { name, username, category, tags, notes, starred }
    Object.assign(entry, metadata, { folderId, updatedAt: now(), ...(typeof password === 'string' && password !== '' && { password }) })
    writeState(state)
    return
  }
  if (method === 'DELETE') {
    entry.deletedAt = now()
    writeState(state)
    return
  }
  return missing()
}

function fileRevision(file: Entity) {
  return JSON.stringify([file.name, file.contentRevision ?? null])
}

function fileSnapshot(path: string) {
  const fileId = path.split('/')[2]
  const state = readState()
  const user = actor(state)
  const file = state.resources.files.find(item => item.id === fileId)
  if (!file || !demoPermission(state, user, String(file.organizationId), 'files', false, file.id))
    throw new ApiError(404, "File not found.")
  return { blob: dataUrlBlob(state.fileContents[file.id]), revision: fileRevision(file) }
}

function validateNetworkProjectName(name: string) {
  if (!/^.+\.json$/i.test(name) || name !== name.trim() || name.length > 240 ||
      /[<>:"/\\|?*]/.test(name) || [...name].some(character => character < ' '))
    throw new ApiError(400, "Choose a network project with a .json file name.")
}

async function validateNetworkProject(file: File) {
  validateNetworkProjectName(file.name)
  if (file.size > 10 * 1024 * 1024) throw new ApiError(400, "Network projects must be at most 10 MiB.")
  const data = await file.text().then(text => {
    try { return JSON.parse(text) }
    catch { return null }
  })
  if (!data || typeof data.name !== "string" || !Array.isArray(data.devices) || !Array.isArray(data.links))
    throw new ApiError(400, "The file is not a valid Network Architect project JSON.")
}

function ordinaryFileMime(file: File) {
  return file.type && file.type !== NETWORK_PROJECT_MIME ? file.type : "application/octet-stream"
}

async function upload<T>(path: string, file: File): Promise<T> {
  const url = new URL(path, "https://demo.local")
  const state = readState()
  const currentUser = actor(state)
  if (url.pathname === "/files/upload") {
    const orgId = organizationId(url)
    const folderId = url.searchParams.get("folderId") ?? undefined
    const networkProject = url.searchParams.get("networkProject") === "true"
    if (!demoPermission(state, currentUser, orgId, 'files', true)) throw new ApiError(403, "Access forbidden.")
    if (networkProject) {
      if (folderId) throw new ApiError(400, "Network projects are stored in the network project library.")
      await validateNetworkProject(file)
    }
    const created = {
      id: id(),
      organizationId: orgId,
      folderId,
      name: file.name,
      mimeType: networkProject ? NETWORK_PROJECT_MIME : ordinaryFileMime(file),
      size: file.size,
      uploadedAt: now(),
    } as Entity
    const content = await dataUrl(file)
    const latest = readState()
    latest.resources.files.push(created)
    latest.fileContents[created.id] = content
    writeState(latest)
    return created as T
  }
  const replacement = url.pathname.match(/^\/files\/([^/]+)\/replace$/)
  if (replacement) {
    const networkProject = state.resources.files.find(value => value.id === replacement[1])?.mimeType === NETWORK_PROJECT_MIME
    if (networkProject) await validateNetworkProject(file)
    const content = await dataUrl(file)
    const latest = readState()
    const user = actor(latest)
    const item = latest.resources.files.find(value => value.id === replacement[1])
    if (!item || !demoPermission(latest, user, String(item.organizationId), 'files', false, item.id))
      throw new ApiError(404, "File not found.")
    if (!demoPermission(latest, user, String(item.organizationId), 'files', true, item.id))
      throw new ApiError(403, "Access forbidden.")
    const revision = url.searchParams.get("revision")
    if (revision !== null && (revision !== fileRevision(item) || (!networkProject && file.name !== item.name)))
      throw new ApiError(409, "This file changed. Reopen it before editing again.")
    Object.assign(item, {
      name: networkProject ? item.name : file.name,
      mimeType: networkProject ? NETWORK_PROJECT_MIME : ordinaryFileMime(file),
      size: file.size,
      contentRevision: id(),
    })
    latest.fileContents[item.id] = content
    writeState(latest)
    return withVisibleLinks(item, readableAssetIds(latest, user, String(item.organizationId))) as T
  }
  const document = url.pathname.match(
    /^\/(contracts|warranties)\/([^/]+)\/document$/,
  )
  if (document) {
    const item = state.resources[(document[1]! as ResourceName)].find(
      (value) => value.id === document[2],
    )
    if (!item) throw new ApiError(404, "Demo item not found.")
    item.document = {
      name: file.name,
      mimeType: file.type || "application/octet-stream",
      size: file.size,
    }
    state.fileContents[`document:${item.id}`] = await dataUrl(file)
    writeState(state)
    return item as T
  }
  throw new ApiError(
    501,
    `Upload is not available in demo mode: ${url.pathname}`,
  )
}

export const mockApi = { request, upload, fileSnapshot }
