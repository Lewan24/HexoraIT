import assert from "node:assert/strict"
import test from "node:test"
import { readFile } from "node:fs/promises"
import ts from "typescript"

const source = await readFile(
  new URL("../src/api/mockApi.ts", import.meta.url),
  "utf8",
)
const standaloneSource = source
  .replace('"../lib/serviceSchedule"', JSON.stringify(import.meta.resolve("../src/lib/serviceSchedule.ts")))
  .replace('"../lib/ipRange"', JSON.stringify(import.meta.resolve("../src/lib/ipRange.ts")))
  .replace(
    /import \{ ApiError \} from ["']\.\/errors["']/,
    `class ApiError extends Error { constructor(status, message, details) { super(message); this.status = status; this.details = details } }`,
  )
  .replace(
    /import \{ MODULE_ID, RESOURCES \} from ["']\.\.\/lib\/permissions["']/,
    `const MODULE_ID = '00000000-0000-0000-0000-000000000000'; const RESOURCES = ['dashboard','assets','passwords','networks','licenses','contacts','contracts','plans','incidents','knowledge','tasks','projects','groups','warranty','diagram','files','settings']`,
  )
  .replace(
    /import \{ DEMO_ACCOUNTS, DEMO_STORAGE_KEY \} from ["']\.\.\/demo["']/,
    `const DEMO_STORAGE_KEY = 'hexorait_demo_state_v1'; const DEMO_ACCOUNTS = { user: { email: 'demo@hexorait.local', password: 'DemoUser123!' }, admin: { email: 'admin@hexorait.local', password: 'DemoAdmin123!' } }`,
  )
const compiled = ts.transpileModule(standaloneSource, {
  compilerOptions: {
    module: ts.ModuleKind.ESNext,
    target: ts.ScriptTarget.ESNext,
  },
}).outputText
const { mockApi } = await import(
  `data:text/javascript;base64,${Buffer.from(compiled).toString("base64")}`
)

class MemoryStorage {
  values = new Map()
  getItem(key) {
    return this.values.get(key) ?? null
  }
  setItem(key, value) {
    this.values.set(key, String(value))
  }
  removeItem(key) {
    this.values.delete(key)
  }
  clear() {
    this.values.clear()
  }
}

globalThis.localStorage = new MemoryStorage()

async function signIn(email, password) {
  const result = await mockApi.request(
    "POST",
    "/auth/login",
    JSON.stringify({ email, password }),
  )
  localStorage.setItem("auth_token", result.token)
  return result
}

test("demo transport seeds accounts and persists CRUD changes in localStorage", async () => {
  localStorage.clear()
  const auth = await signIn("admin@hexorait.local", "DemoAdmin123!")
  assert.equal(auth.user.systemRole, "Admin")

  const organizations = await mockApi.request("GET", "/organizations")
  assert.equal(organizations.length, 1)
  const organizationId = organizations[0].id

  const created = await mockApi.request(
    "POST",
    `/assets?organizationId=${organizationId}`,
    JSON.stringify({
      name: "Browser-only asset",
      type: "Server",
      status: "online",
      starred: false,
    }),
  )
  await mockApi.request("PATCH", `/assets/${created.id}/star`)
  const assets = await mockApi.request(
    "GET",
    `/assets?organizationId=${organizationId}`,
  )
  assert.equal(assets.find((item) => item.id === created.id).starred, true)
  assert.ok(localStorage.getItem("hexorait_demo_state_v1"))
})

test("admin edits appear in the organization picker and existing members disappear", async () => {
  localStorage.clear()
  await signIn("admin@hexorait.local", "DemoAdmin123!")
  const [org] = await mockApi.request("GET", "/organizations")
  const path = `/organizations/${org.id}`
  const account = await mockApi.request("POST", "/admin/users", JSON.stringify({
    email: "first@example.test", displayName: "First", password: "example-password", systemRole: "User"
  }))
  const edit = changes => mockApi.request("PUT", `/admin/users/${account.id}`, JSON.stringify(changes))
  await assert.rejects(() => edit({displayName: "Second", email: "DEMO@hexorait.local"}), e => e.status === 409)
  await edit({displayName: "Second", email: "second@example.test"})
  const candidates = () => mockApi.request("GET", path + "/member-candidates")
  assert.deepEqual(await candidates(), [{userId: account.id, email: "second@example.test", displayName: "Second"}])
  await mockApi.request("POST", path + "/members", JSON.stringify({email: "second@example.test", role: "Member"}))
  assert.equal((await candidates()).length, 0)
  await signIn("demo@hexorait.local", "DemoUser123!")
  await assert.rejects(candidates, e => e.status === 403)
  await assert.rejects(() => edit({displayName: "Third", email: "third@example.test"}), e => e.status === 403)
})

test("demo user and administrator keep distinct system roles", async () => {
  localStorage.clear()
  const auth = await signIn("demo@hexorait.local", "DemoUser123!")
  assert.equal(auth.user.systemRole, "User")
  await assert.rejects(
    () => mockApi.request("GET", "/admin/users"),
    (error) => error.status === 403,
  )
})

test('demo dashboard layout is scoped to the current user and organization', async () => {
  localStorage.clear()
  await signIn('admin@hexorait.local', 'DemoAdmin123!')
  const [organization] = await mockApi.request('GET', '/organizations')
  const path = '/dashboard-layout?organizationId=' + organization.id
  const adminLayout = { sectionOrder: ['audits', 'statistics'], hiddenSections: ['contacts'], maxItems: 4 }
  await mockApi.request('PUT', path, JSON.stringify(adminLayout))

  await signIn('demo@hexorait.local', 'DemoUser123!')
  assert.equal(await mockApi.request('GET', path), null)
  await mockApi.request('PUT', path, JSON.stringify({ ...adminLayout, hiddenSections: [] }))
  assert.deepEqual((await mockApi.request('GET', path)).hiddenSections, [])

  await signIn('admin@hexorait.local', 'DemoAdmin123!')
  assert.deepEqual(await mockApi.request('GET', path), adminLayout)
})

test('demo vault keeps nested folders, hides trashed passwords and restores the original credential', async () => {
  localStorage.clear()
  await signIn('admin@hexorait.local', 'DemoAdmin123!')
  const [organization] = await mockApi.request('GET', '/organizations')
  const query = `?organizationId=${organization.id}`
  const post = (path, body) => mockApi.request('POST', path, JSON.stringify(body))
  const parent = await post(`/passwords/folders${query}`, { name: 'Environment' })
  const [entry] = await post(`/passwords/import${query}`, [{
    name: 'Service', username: 'login', password: 'test secret', category: 'Other', folderId: parent.id, folderPath: ['Nested'],
  }])
  assert.equal(entry.password, undefined)
  const folders = await mockApi.request('GET', `/passwords/folders${query}`)
  assert.equal(folders.find(folder => folder.id === entry.folderId).parentId, parent.id)
  await mockApi.request('DELETE', `/passwords/folders/${parent.id}${query}`)
  const moved = await mockApi.request('GET', `/passwords/folders${query}`)
  assert.equal(moved.find(folder => folder.id === entry.folderId).parentId, null)
  await mockApi.request('DELETE', `/passwords/${entry.id}`)
  assert.ok(!(await mockApi.request('GET', `/passwords${query}`)).some(item => item.id === entry.id))
  await assert.rejects(() => mockApi.request('GET', `/passwords/${entry.id}/reveal`), error => error.status === 404)
  const [deleted] = await mockApi.request('GET', `/passwords/trash${query}`)
  assert.equal(deleted.password, undefined)
  assert.ok(deleted.deletedAt)
  const restored = await post(`/passwords/trash/${entry.id}/restore`)
  assert.equal(restored.folderId, entry.folderId)
  assert.equal(await mockApi.request('GET', `/passwords/${entry.id}/reveal`), 'test secret')
})

test('temporary organization modules and documentation survive archiving and reactivation', async () => {
  localStorage.clear()
  await signIn('admin@hexorait.local', 'DemoAdmin123!')
  const org = await mockApi.request('POST', '/organizations', JSON.stringify({ name: 'One-off engagement', color: '#2563eb', initials: 'OE', description: '', isTemporary: true }))
  assert.equal(org.isTemporary, true)
  assert.equal(org.isArchived, false)
  const prefs = await mockApi.request('GET', `/organizations/${org.id}/customization`)
  assert.ok(prefs.hiddenModules.includes('diagram'))
  assert.ok(!prefs.hiddenModules.includes('files'))
  const contact = await mockApi.request('POST', `/contacts?organizationId=${org.id}`, JSON.stringify({ name: 'Client contact' }))
  await mockApi.request('POST', `/organizations/${org.id}/archive`)
  const archived = await mockApi.request('GET', `/organizations/${org.id}`)
  assert.equal(archived.isArchived, true)
  assert.ok(archived.archivedAt)
  assert.ok((await mockApi.request('GET', '/organizations')).some(item => item.id === org.id))
  await mockApi.request('POST', `/organizations/${org.id}/unarchive`)
  const restored = await mockApi.request('GET', `/organizations/${org.id}`)
  assert.equal(restored.isArchived, false)
  assert.equal(restored.archivedAt, null)
  assert.deepEqual((await mockApi.request('GET', `/organizations/${org.id}/customization`)).hiddenModules, prefs.hiddenModules)
  assert.ok((await mockApi.request('GET', `/contacts?organizationId=${org.id}`)).some(item => item.id === contact.id))
  await signIn('demo@hexorait.local', 'DemoUser123!')
  await assert.rejects(() => mockApi.request('POST', `/organizations/${org.id}/archive`), error => error.status === 403)
})

test('demo indices persist, order metadata and reject foreign batches and read-only writes', async () => {
  localStorage.clear()
  const auth = await signIn('admin@hexorait.local', 'DemoAdmin123!')
  const org = auth.organizations[0].id
  const path = `/organizations/${org}/record-order/contacts`
  const contacts = await mockApi.request('GET', '/contacts?organizationId=' + org)
  const contact = contacts[0]
  const saved = await mockApi.request('PATCH', path, { changes: [{ id: contact.id, sortIndex: 25 }] })
  assert.equal(saved[0].sortIndex, 25)
  assert.equal((await mockApi.request('GET', path))[0].sortIndex, 25)
  await assert.rejects(mockApi.request('PATCH', path, { changes: [{ id: contact.id, sortIndex: 1 }, { id: 'foreign-id', sortIndex: 2 }] }), error => error.status === 400)
  assert.equal((await mockApi.request('GET', path))[0].sortIndex, 25)
  const state = JSON.parse(localStorage.getItem('hexorait_demo_state_v1'))
  state.memberships.find(x => x.userId === auth.user.id).role = 'ReadOnly'
  localStorage.setItem('hexorait_demo_state_v1', JSON.stringify(state))
  await assert.rejects(mockApi.request('PATCH', path, { changes: [{ id: contact.id, sortIndex: 5 }] }), error => error.status === 403)
})

test('demo network synchronization is idempotent and preserves manual rows and manual edits', async () => {
  localStorage.clear()
  const auth = await signIn('admin@hexorait.local', 'DemoAdmin123!')
  const org = auth.organizations[0].id
  const state = JSON.parse(localStorage.getItem('hexorait_demo_state_v1'))
  state.resources.assets = [{ id: 'asset-a', organizationId: org, name: 'Server', ip: '10.1.2.8' }, { id: 'asset-b', organizationId: org, name: 'IPv6 server', ip: '2001:db8::9' }]
  state.resources.subnets = [{ id: 'broad', organizationId: org, name: 'Broad', cidr: '10.0.0.0/8', ips: [] }, { id: 'lan', organizationId: org, name: 'LAN', cidr: '10.1.2.0/24', ips: [{ id: 'printer', ip: '10.1.2.99', label: 'Printer', notes: 'Preserve notes' }] }, { id: 'v6', organizationId: org, name: 'IPv6', cidr: '2001:db8::/64', ips: [] }]
  localStorage.setItem('hexorait_demo_state_v1', JSON.stringify(state))
  const path = '/subnets/sync-assets?organizationId=' + org
  assert.equal((await mockApi.request('POST', path)).added, 2)
  assert.equal((await mockApi.request('POST', path)).unchanged, 2)
  let subnets = await mockApi.request('GET', '/subnets?organizationId=' + org)
  const lan = subnets.find(x => x.id === 'lan')
  assert.equal(lan.ips.length, 2)
  assert.equal(lan.ips.find(x => x.id === 'printer').notes, 'Preserve notes')
  const automatic = lan.ips.find(x => x.assetId === 'asset-a')
  await mockApi.request('PUT', '/subnets/lan/ips/' + automatic.id, { ...automatic, label: 'Manual' })
  await mockApi.request('POST', path)
  subnets = await mockApi.request('GET', '/subnets?organizationId=' + org)
  assert.equal(subnets.find(x => x.id === 'lan').ips.find(x => x.id === automatic.id).label, 'Manual')
})

test('private note cards store Markdown unchanged, remain scoped to their author and support saved indices', async () => {
  localStorage.clear()
  const auth = await signIn('admin@hexorait.local', 'DemoAdmin123!')
  const org = auth.organizations[0].id, path = `/organizations/${org}/private-notes`
  const content = '# Header\n**Bold**\nSecond line\n<script>text only</script>'
  const note = await mockApi.request('POST', path, { title: 'Personal', content, userId: 'forged-author' })
  assert.equal(note.userId, auth.user.id)
  assert.equal(note.content, content)
  await mockApi.request('PATCH', `/organizations/${org}/record-order/private-notes`, { changes: [{ id: note.id, sortIndex: 40 }] })
  const saved = await mockApi.request('PUT', path + '/' + note.id, { title: 'Renamed', content })
  assert.equal(saved.sortIndex, 40)
  await signIn('demo@hexorait.local', 'DemoUser123!')
  assert.deepEqual(await mockApi.request('GET', path), [])
  await assert.rejects(mockApi.request('PUT', path + '/' + note.id, { title: 'Other author', content: '' }), error => error.status === 404)
})

test('drag status transport preserves task fields and rejects invalid or read-only changes', async () => {
  localStorage.clear()
  const auth = await signIn('admin@hexorait.local', 'DemoAdmin123!')
  const org = auth.organizations[0].id
  const task = (await mockApi.request('GET', '/tasks?organizationId=' + org))[0]
  const previous = structuredClone(task)
  const path = '/tasks/' + task.id + '/status'
  await mockApi.request('PATCH', path, { status: 'done', title: 'Ignored title' })
  const saved = (await mockApi.request('GET', '/tasks?organizationId=' + org)).find(x => x.id === task.id)
  assert.deepEqual(saved, { ...previous, status: 'done' })
  await assert.rejects(mockApi.request('PATCH', path, { status: 'invalid' }), error => error.status === 400)
  const state = JSON.parse(localStorage.getItem('hexorait_demo_state_v1'))
  state.memberships.find(x => x.userId === auth.user.id).role = 'ReadOnly'
  localStorage.setItem('hexorait_demo_state_v1', JSON.stringify(state))
  await assert.rejects(mockApi.request('PATCH', path, { status: 'todo' }), error => error.status === 403)
})

test('file links span folders, reject duplicates and detach without removing the file', async () => {
  localStorage.clear()
  await signIn('admin@hexorait.local', 'DemoAdmin123!')
  const org = (await mockApi.request('GET', '/organizations'))[0].id
  const state = JSON.parse(localStorage.getItem('hexorait_demo_state_v1'))
  const device = state.resources.assets.find(a => a.organizationId === org).id
  state.resources.files.push({ id: 'guide', organizationId: org, name: 'guide.txt', folderId: 'manuals' })
  localStorage.setItem('hexorait_demo_state_v1', JSON.stringify(state))
  const setLinks = assetIds => mockApi.request('PATCH', '/files/guide/assets', JSON.stringify({ assetIds }))
  const list = () => mockApi.request('GET', `/files?organizationId=${org}&assetId=${device}`)
  await assert.rejects(setLinks([device, device]), { status: 400 })
  await assert.rejects(setLinks(['unknown']), { status: 400 })
  await setLinks([device])
  assert.equal((await list())[0].name, 'guide.txt')
  await assert.rejects(mockApi.request('DELETE', '/assets/' + device), { status: 409 })
  await setLinks([])
  assert.deepEqual(await list(), [])
  assert.equal((await mockApi.request('GET', `/files?organizationId=${org}&folderId=manuals`))[0].id, 'guide')
})

test('one directed dependency is visible on both devices and can only be removed at its source', async () => {
  localStorage.clear()
  await signIn('admin@hexorait.local', 'DemoAdmin123!')
  const org = (await mockApi.request('GET', '/organizations'))[0].id
  const [vm, host] = await mockApi.request('GET', '/assets?organizationId=' + org)
  const path = device => `/assets/${device.id}/relations`
  const create = targetId => mockApi.request('POST', path(vm), JSON.stringify({ targetId, kind: 'runsOn' }))
  await assert.rejects(create(vm.id), { status: 400 })
  await assert.rejects(create('unknown'), { status: 400 })
  const link = await create(host.id)
  await assert.rejects(create(host.id), { status: 409 })
  for (const device of [vm, host]) {
    assert.deepEqual(await mockApi.request('GET', path(device)), [link])
    await assert.rejects(mockApi.request('DELETE', '/assets/' + device.id), { status: 409 })
  }
  await assert.rejects(mockApi.request('DELETE', path(host) + '/' + link.id), { status: 404 })
  await mockApi.request('DELETE', path(vm) + '/' + link.id)
  assert.deepEqual(await mockApi.request('GET', path(host)), [])
})

test('stocktake resumes after a scan and prevents double counting and edits after close', async () => {
  localStorage.clear()
  await signIn('admin@hexorait.local', 'DemoAdmin123!')
  const org = (await mockApi.request('GET', '/organizations'))[0].id
  const url = '/stocktakes?organizationId=' + org
  const [device, extra] = await mockApi.request('GET', '/assets?organizationId=' + org)
  const sheet = await mockApi.request('POST', url, JSON.stringify({ assetIds: [device.id] }))
  const endpoint = '/stocktakes/' + sheet.id + '?organizationId=' + org
  const update = (version, action, assetId) => mockApi.request('PATCH', endpoint, JSON.stringify({ version, action, assetId }))
  await update(1, 'scan', device.id)
  assert.equal((await mockApi.request('GET', url))[0].id, sheet.id)
  assert.equal((await update(2, 'scan', device.id)).version, 2)
  await update(2, 'scan', extra.id)
  const saved = await mockApi.request('GET', endpoint)
  assert.equal(saved.rows.filter(r => r.expected && r.seenAt).length, 1)
  assert.equal(saved.rows.filter(r => !r.expected).length, 1)
  await update(3, 'close')
  await assert.rejects(update(4, 'undo', device.id), { status: 409 })
})

test('location selection, rename and clearing preserve original descriptions and hardware fields', async () => {
  localStorage.clear()
  await signIn('admin@hexorait.local', 'DemoAdmin123!')
  const org = (await mockApi.request('GET', '/organizations'))[0].id
  const url = '/assets/locations?organizationId=' + org
  const [device] = await mockApi.request('GET', '/assets?organizationId=' + org)
  const site = await mockApi.request('POST', url, JSON.stringify({ name: 'HQ' }))
  const room = await mockApi.request('POST', url, JSON.stringify({ name: '101', parentId: site.id }))
  const endpoint = '/assets/locations/' + site.id + '?organizationId=' + org
  const specifications = [{ label: 'RAM', value: '16 GB' }]
  await mockApi.request('PUT', '/assets/' + device.id, JSON.stringify({ locationId: room.id, specifications }))
  await mockApi.request('PUT', endpoint, JSON.stringify({ name: 'Office' }))
  const read = async () => (await mockApi.request('GET', '/assets?organizationId=' + org)).find(a => a.id === device.id)
  assert.equal((await read()).location, 'Office › 101')
  await assert.rejects(mockApi.request('DELETE', endpoint))
  await mockApi.request('PATCH', url, JSON.stringify({ assetIds: [device.id], locationId: null }))
  const saved = await read()
  assert.equal(saved.location, '')
  assert.equal(saved.originalLocation, device.location)
  assert.deepEqual(saved.specifications, specifications)
})

test('device history includes field names without copying notes and respects device scope', async () => {
  localStorage.clear()
  await signIn('admin@hexorait.local', 'DemoAdmin123!')
  const org = (await mockApi.request('GET', '/organizations'))[0].id
  const [device, other] = await mockApi.request('GET', '/assets?organizationId=' + org)
  await mockApi.request('PUT', '/assets/' + device.id, JSON.stringify({
    type: 'VirtualMachine', technicalOwner: 'Virtualization', criticality: 'High', notes: 'SECRET_BODY',
  }))
  const history = await mockApi.request('GET', '/assets/' + device.id + '/history?page=1')
  assert.deepEqual(history.items[0].changedFields, ['Type', 'TechnicalOwner', 'Criticality', 'Notes'])
  assert.ok(history.items[0].actorName)
  assert.doesNotMatch(JSON.stringify(history), /SECRET_BODY/)
  assert.deepEqual(history.items[0].changes.map(c => c.field), ['Type', 'TechnicalOwner', 'Criticality'])
  await assert.rejects(mockApi.request('PUT', '/assets/' + device.id, JSON.stringify({ location: 'Free text' })), { status: 400 })
  for (const name of ['Rack A', 'Rack B']) {
    const place = await mockApi.request('POST', '/assets/locations?organizationId=' + org, JSON.stringify({ name }))
    await mockApi.request('PUT', '/assets/' + device.id, JSON.stringify({ locationId: place.id }))
  }
  const moves = await mockApi.request('GET', '/assets/' + device.id + '/history')
  assert.deepEqual(moves.items[0].changes, [{ field: 'Location', oldValue: 'Rack A', newValue: 'Rack B' }])
  assert.equal(moves.items[1].changes[0].oldValue, device.location)
  const activity = await mockApi.request('GET', '/organizations/' + org + '/activity')
  assert.doesNotMatch(JSON.stringify(activity), /Rack A|Rack B/)
  assert.deepEqual((await mockApi.request('GET', '/assets/' + other.id + '/history')).items, [])
  await assert.rejects(mockApi.request('GET', '/assets/unknown/history'), { status: 404 })
})

test('inventory types include laptops, virtual machines and retail devices in both languages', async () => {
  const { ASSET_TYPES } = await import('../src/lib/assetOptions.ts')
  assert.equal(new Set(ASSET_TYPES).size, ASSET_TYPES.length)
  for (const type of ['Laptop', 'VirtualMachine', 'CashRegister']) assert.ok(ASSET_TYPES.includes(type))
  for (const lang of ['en', 'pl']) {
    const labels = JSON.parse(await readFile(new URL('../src/i18n/' + lang + '.json', import.meta.url), 'utf8'))
    for (const type of ASSET_TYPES) assert.ok(labels[type], lang + ' ' + type)
  }
})

test('demo review cycle, device flag, publication and reports keep the correct article version', async () => {
  localStorage.clear()
  await signIn('admin@hexorait.local', 'DemoAdmin123!')
  const org = (await mockApi.request('GET', '/organizations'))[0].id
  const settings = { owner: 'Team', nextReview: '2026-02-01', reviewDays: 90, reason: 'First', draft: true,
    steps: [{ instruction: 'Step A', responsible: 'Pat' }] }
  const created = await mockApi.request('POST', '/knowledge?organizationId=' + org,
    JSON.stringify({ title: 'Test', category: '', content: 'Old', tags: [], assetIds: ['a1'], settings }))
  const url = '/knowledge/' + created.id
  const get = () => mockApi.request('GET', url)
  const history = () => mockApi.request('GET', url + '/history?page=1')
  const command = async (action, extra) => mockApi.request('POST', url + '/actions', JSON.stringify({ action, changeToken: (await get()).changeToken, ...extra }))
  assert.equal(created.state, 'draft')
  await command('submit')
  await command('publish')
  await command('start')
  const run = (await history())[0]
  await mockApi.request('PUT', '/assets/a1', JSON.stringify({ ip: '10.20.0.22' }))
  assert.equal((await get()).requiresReview, true)
  assert.equal((await get()).nextReview, settings.nextReview)
  await command('verify')
  const verified = await get()
  assert.equal(verified.requiresReview, false)
  assert.equal(verified.nextReview, new Date(Date.parse(verified.verifiedAt) + 90 * 86400000).toISOString().slice(0, 10))
  await mockApi.request('PUT', url, JSON.stringify({ content: 'Changed', settings: { ...settings, changeToken: verified.changeToken, steps: [] } }))
  await command('confirm', { recordId: run.id, step: 0 })
  const report = (await history()).find(r => r.kind === 'run')
  assert.equal(report.snapshot.content, 'Old')
  assert.equal(report.confirmations.length, 1)
  await assert.rejects(command('confirm', { recordId: run.id, step: 0 }), { status: 409 })
  await command('restore', { recordId: (await history()).at(-1).id, reason: 'Undo' })
  assert.equal((await get()).content, 'Old')
})

test('inventory links stay unique and old values survive editing', async () => {
  localStorage.clear()
  await signIn('admin@hexorait.local', 'DemoAdmin123!')
  const org = (await mockApi.request('GET', '/organizations'))[0].id
  const path = '/inventory?organizationId=' + org
  const row = { name: 'Server', number: 'IT/1', receivedOn: null, unitValue: 20, quantity: 1, assetIds: ['a1'], fields: [{ label: 'Site', value: 'A' }] }
  const id = await mockApi.request('POST', path, JSON.stringify(row))
  await assert.rejects(mockApi.request('POST', path, JSON.stringify({ ...row, number: 'IT/2' })), { status: 409 })
  await assert.rejects(mockApi.request('POST', path, JSON.stringify({ ...row, number: 'it/1', assetIds: [] })), { status: 409 })
  await mockApi.request('PUT', '/inventory/' + id + '?organizationId=' + org, JSON.stringify({ ...row, version: 1, fields: [{ label: 'Site', value: 'B' }] }))
  const history = await mockApi.request('GET', '/inventory/' + id + '/history')
  assert.deepEqual(history.map(e => e.fields[0].value), ['B', 'A'])
  await assert.rejects(mockApi.request('DELETE', '/assets/a1'), { status: 409 })
  await assert.rejects(mockApi.request('DELETE', '/inventory/' + id + '?version=2'), { status: 409 })
})

test('bulk trash rejects a stale selection without partial changes and never returns secrets', async () => {
  localStorage.clear()
  await signIn('admin@hexorait.local', 'DemoAdmin123!')
  const org = (await mockApi.request('GET', '/organizations'))[0].id
  const url = '/passwords?organizationId=' + org
  const trash = '/passwords/trash?organizationId=' + org
  const other = await mockApi.request('POST', url, JSON.stringify({ name: 'Another', password: 'SECRET_VALUE' }))
  await assert.rejects(mockApi.request('POST', trash, JSON.stringify([other.id, 'missing'])), { status: 404 })
  assert.equal((await mockApi.request('GET', url)).length, 2)
  await mockApi.request('POST', trash, JSON.stringify([other.id, 'p1']))
  assert.equal((await mockApi.request('GET', url)).length, 0)
  const removed = await mockApi.request('GET', trash)
  assert.equal(removed.length, 2)
  assert.doesNotMatch(JSON.stringify(removed), /SECRET_VALUE/)
})

test('service renewal preserves price history and has its own PDF selection', async () => {
  localStorage.clear()
  await signIn('admin@hexorait.local', 'DemoAdmin123!')
  const org = (await mockApi.request('GET', '/organizations'))[0].id
  const created = await mockApi.request('POST', '/contracts?organizationId=' + org, JSON.stringify({
    name: 'TLS example.test', startDate: '2025-01-01', endDate: '2026-01-01', value: 120, currency: 'PLN',
    autoRenew: true, service: { kind: 'Certificate', billing: 'Yearly', issuer: 'Demo CA' },
  }))
  const url = '/contracts/' + created.id
  const renewal = JSON.stringify({ ...created, confirmRenewal: true, endDate: '2027-01-01', value: 145 })
  await mockApi.request('PUT', url, renewal)
  await assert.rejects(mockApi.request('PUT', url, renewal), { status: 409 })
  const saved = await mockApi.request('GET', url)
  assert.deepEqual(saved.renewals.map(r => [r.oldCost, r.newCost]), [[120, 145]])
  const docs = '/organizations/' + org + '/documentation/'
  const { sections } = await mockApi.request('GET', docs + 'options')
  assert.ok(!sections.some(section => section.key === 'diagram'))
  for (const key of ['locations', 'inventory', 'services', 'stocktakes'])
    assert.equal(sections.filter(s => s.key === key).length, 1)
  assert.ok((await mockApi.request('GET', docs + 'items/services')).some(s => s.id === created.id))
  assert.ok(!(await mockApi.request('GET', docs + 'items/contracts')).some(s => s.id === created.id))
})

test('asset photos can be replaced and removed independently of asset updates', async () => {
  localStorage.clear()
  await signIn('admin@hexorait.local', 'DemoAdmin123!')
  const org = (await mockApi.request('GET', '/organizations'))[0].id
  const path = '/assets?organizationId=' + org
  const device = await mockApi.request('POST', path, JSON.stringify({name:'Switch', type:'Switch', portsPerRow:12}))
  const url = '/assets/' + device.id + '/photos'
  const first = {id:crypto.randomUUID(),content:'/9j/2Q=='}
  const next = {...first,id:crypto.randomUUID()}
  const put = changes => mockApi.request('PUT',url,JSON.stringify(changes))
  await put([first])
  await mockApi.request('PUT','/assets/'+device.id,JSON.stringify({name:'SW',photoIds:[],portsPerRow:24}))
  const updated = (await mockApi.request('GET',path)).find(a=>a.id===device.id)
  assert.deepEqual(updated.photoIds,[first.id])
  assert.equal(updated.portsPerRow,12)
  await put([{id:first.id,content:null},next])
  await assert.rejects(mockApi.request('GET',url+'/'+first.id),{status:404})
  assert.equal((await mockApi.request('GET',url+'/'+next.id)).type,'image/jpeg')
  await put([{id:next.id,content:null}])
  await assert.rejects(mockApi.request('GET',url+'/'+next.id),{status:404})
})

test('rack patch cords follow a mount and reserve both endpoints until disconnected', async () => {
  localStorage.clear()
  await signIn('admin@hexorait.local', 'DemoAdmin123!')
  const org = (await mockApi.request('GET', '/organizations'))[0].id
  const post = (url, body) => mockApi.request('POST',url,JSON.stringify(body))
  const put = (url, body) => mockApi.request('PUT',url,JSON.stringify(body))
  const assets = '/assets?organizationId=' + org
  const rack = await post(assets,{type:'Rack',name:'Rack A',rackUnits:10})
  const device = await post(assets,{type:'Switch',name:'SW-1'})
  const panel = {id:crypto.randomUUID(),name:'P1',firstUnit:1,height:1,ports:[{connected:false,description:''}]}
  const path = '/assets/'+rack.id
  await put(path+'/hardware',{version:0,panels:[panel],ports:[],managedSwitch:false})
  const mount = await post(path+'/relations',{kind:'rackMount',targetId:device.id,firstUnit:2,height:1})
  const relation = path+'/relations/'+mount.id
  const route = relation+'/patch-cord?disconnect='
  const cord = {panelId:panel.id,panelPort:1,switchPort:24,color:5}
  await assert.rejects(put(route+'false',{...cord,switchPort:25}),{status:400})
  await put(route+'false',cord)
  await assert.rejects(put(route+'false',{...cord,switchPort:2}),{status:409})
  await put(relation+'/position',{firstUnit:6,height:2})
  assert.deepEqual((await mockApi.request('GET',path+'/relations'))[0].patchCords,[cord])
  const readDevice = async id => (await mockApi.request('GET',assets)).find(a=>a.id===id)
  assert.equal((await readDevice(rack.id)).panels[0].ports[0].connected,true)
  const sw = await readDevice(device.id)
  assert.equal(sw.ports[23].connected,true)
  sw.ports[23] = {connected:false,description:'Desk 8'}
  const settings = {version:1,ports:sw.ports,panels:[],managedSwitch:false,portsPerSection:8}
  await assert.rejects(put('/assets/'+device.id+'/hardware',{...settings,portsPerSection:0}),{status:400})
  await put('/assets/'+device.id+'/hardware',settings)
  assert.equal((await readDevice(device.id)).ports[23].connected,true)
  assert.equal((await readDevice(device.id)).portsPerSection,8)
  const remove = {version:2,panels:[],ports:[],managedSwitch:false,confirmLoss:true}
  await assert.rejects(put(path+'/hardware',remove),{status:409})
  await put(route+'true',cord)
  assert.deepEqual((await readDevice(device.id)).ports[23],{connected:false,description:'Desk 8'})
  assert.equal((await readDevice(rack.id)).panels[0].ports[0].connected,false)
  await put(path+'/hardware',{...remove,version:3})
})

test('disconnecting a panel and a switch clears manual flags only on the chosen device', async () => {
  localStorage.clear()
  await signIn('admin@hexorait.local', 'DemoAdmin123!')
  const org = (await mockApi.request('GET', '/organizations'))[0].id
  const post = (url, body) => mockApi.request('POST',url,JSON.stringify(body))
  const put = (url, body) => mockApi.request('PUT',url,JSON.stringify(body))
  const assets = '/assets?organizationId=' + org
  const rack = await post(assets,{type:'Rack',name:'Rack A',rackUnits:10})
  const ports = [{connected:true,description:'Desk'}, {connected:false,description:'Office'}]
  const device = await post(assets,{type:'Switch',name:'SW-1',ports})
  const panel = {id:crypto.randomUUID(),name:'P1',firstUnit:1,height:1,ports}
  const path = '/assets/'+rack.id
  await put(path+'/hardware',{version:0,panels:[panel],ports:[],managedSwitch:false})
  const mount = await post(path+'/relations',{kind:'rackMount',targetId:device.id,firstUnit:2,height:1})
  await put(path+'/relations/'+mount.id+'/patch-cord?disconnect=false',
    {panelId:panel.id,panelPort:2,switchPort:2,color:0})
  const bulk = path+'/disconnect-ports'
  const input = {panelId:panel.id,rackVersion:2,cableCount:1}
  await assert.rejects(put(bulk,{...input,cableCount:0}),{status:409})
  await put(bulk,input)
  const read = async id => (await mockApi.request('GET',assets)).find(a=>a.id===id)
  const disconnected = ports.map(p=>({...p,connected:false}))
  assert.deepEqual((await read(rack.id)).panels[0].ports,disconnected)
  assert.deepEqual((await read(device.id)).ports,ports)
  assert.deepEqual((await mockApi.request('GET',path+'/relations'))[0].patchCords,[])
  await put(bulk,{mountId:mount.id,rackVersion:3,switchVersion:2,cableCount:0})
  assert.deepEqual((await read(device.id)).ports,disconnected)
})

test('RJ45 wiring connects independent devices and cross-rack panels without reusing ports', async () => {
  localStorage.clear()
  await signIn('admin@hexorait.local', 'DemoAdmin123!')
  const org = (await mockApi.request('GET', '/organizations'))[0].id
  const post = (url, body) => mockApi.request('POST',url,JSON.stringify(body))
  const put = (url, body) => mockApi.request('PUT',url,JSON.stringify(body))
  const assets = '/assets?organizationId=' + org
  const read = async device => (await mockApi.request('GET',assets)).find(a=>a.id===device.id)
  const rack = await post(assets,{type:'Rack',name:'A',rackSet:'Lab',rackPosition:1,rackUnits:12})
  const peer = await post(assets,{type:'Rack',name:'B',rackSet:'Lab',rackPosition:2,rackUnits:12})
  const sw = await post(assets,{type:'Switch',name:'SW'})
  const ports = [{connected:false,description:'Desk 3'}]
  const pc = await post(assets,{type:'Workstation',name:'PC',ports})
  const panel = {id:crypto.randomUUID(),name:'Patch',firstUnit:5,height:1,ports}
  const path = '/assets/'+rack.id
  await put(path+'/hardware',{version:0,panels:[panel],ports:[],managedSwitch:false})
  const mount = await post('/assets/'+peer.id+'/relations',{kind:'rackMount',targetId:sw.id,firstUnit:3,height:2})
  const url = '/assets/'+sw.id+'/wiring'
  const cord = {sourceId:pc.id,sourcePort:1,switchId:sw.id,switchPort:4,color:3}
  await put(url,cord)
  await assert.rejects(put(url,{...cord,switchPort:5}),{status:409})
  await assert.rejects(put(url,{...cord,sourcePort:2}),{status:400})
  await put(url,{...cord,sourceId:rack.id,panelId:panel.id,switchPort:9})
  const graph = await mockApi.request('GET',url)
  assert.equal(graph.cables.length,2)
  assert.equal((await read(pc)).ports[0].connected,true)
  assert.equal((await read(rack)).panels[0].ports[0].connected,true)
  assert.equal((await read(peer)).rackPosition,2)
  await assert.rejects(put('/assets/'+pc.id+'/hardware',{version:1,ports:[],panels:[],managedSwitch:false,confirmLoss:true}),{status:409})
  const tray = {id:crypto.randomUUID(),name:'Organizer',firstUnit:7,height:1,ports:[],organizer:true}
  const hardware = {version:(await read(rack)).hardwareVersion,panels:[(await read(rack)).panels[0],tray],ports:[],managedSwitch:false}
  await assert.rejects(put(path+'/hardware',{...hardware,panels:[hardware.panels[0],{...tray,height:2}]}),{status:400})
  await put(path+'/hardware',hardware)
  const organizerId = (await read(rack)).panels.find(p=>p.organizer).id
  const cable = graph.cables.find(c=>c.panelId)
  await assert.rejects(put(url+'/route',{cable,rackId:rack.id,organizerId:panel.id}),{status:409})
  await put(url+'/route',{cable,rackId:rack.id,organizerId})
  const routed = (await mockApi.request('GET',url)).cables.find(c=>c.panelId)
  assert.equal(routed.organizerId,organizerId)
  assert.equal(routed.color,cable.color)
  await put(url+'/route',{cable:routed})
  const move = '/assets/'+peer.id+'/relations/'+mount.id+'/position'
  const destination = {destinationRackId:rack.id,firstUnit:4,height:2}
  await assert.rejects(put(move,destination),{status:409})
  const outside = await post(assets,{type:'Rack',name:'Other',rackSet:'Outside',rackUnits:12})
  await assert.rejects(put(move,{...destination,destinationRackId:outside.id}),{status:400})
  await put(move,{...destination,firstUnit:1})
  const moved = await mockApi.request('GET',url)
  assert.equal(moved.mounts.find(m=>m.id===mount.id).sourceId,rack.id)
  assert.deepEqual(moved.cables,graph.cables)
  await put(path+'/disconnect-ports',{mountId:mount.id,rackVersion:(await read(rack)).hardwareVersion,switchVersion:2,cableCount:2})
  assert.deepEqual((await read(pc)).ports,ports)
  assert.deepEqual((await read(rack)).panels[0].ports,ports)
  assert.deepEqual((await mockApi.request('GET',url)).cables,[])
})

test('rack panels are internal and port loss requires confirmation', async () => {
  localStorage.clear()
  await signIn('admin@hexorait.local', 'DemoAdmin123!')
  const org = (await mockApi.request('GET', '/organizations'))[0].id
  const path = '/assets?organizationId=' + org
  const rack = await mockApi.request('POST', path, JSON.stringify({name:'R',type:'Rack',rackUnits:12}))
  const panel = {id:crypto.randomUUID(), name:'PP-1',portsPerRow:12,firstUnit:1,height:1,ports:[{description:'Room 101',connected:true}]}
  const put = (version,panels,confirmLoss = false) => mockApi.request('PUT','/assets/'+rack.id+'/hardware',
    JSON.stringify({version,panels,ports:[],managedSwitch:false,confirmLoss}))
  await assert.rejects(put(0,[{...panel,portsPerRow:0}]),{status:400})
  await put(0,[panel])
  const list = await mockApi.request('GET',path)
  assert.equal(list.find(a=>a.id===rack.id).panels[0].portsPerRow,12)
  assert.equal(list.find(a=>a.id===rack.id).panels[0].ports[0].description,'Room 101')
  assert.ok(!list.some(a=>a.id===panel.id))
  await assert.rejects(put(1,[]),{status:409})
  await put(1,[],true)
})

test('client incidents stay in the portal and lock on staff review even when reopened', async () => {
  localStorage.clear()
  const staff = () => signIn('admin@hexorait.local', 'DemoAdmin123!')
  await staff()
  const org = (await mockApi.request('GET', '/organizations'))[0].id
  const path = '/organizations/' + org
  const login = () => signIn('client@example.test', 'DemoClient123!')
  await mockApi.request('POST', path + '/clients', JSON.stringify({
    email: 'client@example.test', displayName: 'Client', password: 'DemoClient123!',
  }))
  await login()
  const report = { title: 'VPN', description: 'Offline', affectedSystems: ['VPN'], severity: 'high', occurredAt: new Date().toISOString() }
  const incidents = path + '/reports/incidents'
  const { id } = await mockApi.request('POST', incidents, JSON.stringify(report))
  const portal = async () => (await mockApi.request('GET', path + '/reports/portal?part=reports')).incidents[0]
  assert.equal((await portal()).canEdit, true)
  assert.deepEqual(await mockApi.request('GET', '/incidents?organizationId=' + org), [])
  await mockApi.request('PUT', incidents + '/' + id, JSON.stringify({ ...report, title: 'Updated' }))
  await staff()
  for (const status of ['investigating', 'open'])
    await mockApi.request('PUT', '/incidents/' + id, JSON.stringify({ status }))
  await login()
  assert.equal((await portal()).title, 'Updated')
  assert.equal((await portal()).canEdit, false)
  await assert.rejects(mockApi.request('PUT', incidents + '/' + id, JSON.stringify(report)), { status: 409 })
})

test('network sync fills empty IPs and requires current consent for a reservation', async () => {
  localStorage.clear()
  const auth = await signIn('admin@hexorait.local', 'DemoAdmin123!')
  const org = auth.organizations[0].id
  const path = '/subnets/sync-assets?organizationId=' + org
  const state = JSON.parse(localStorage.getItem('hexorait_demo_state_v1'))
  state.resources.assets = [
    { id: 'a', organizationId: org, name: 'Server', ip: '10.0.0.8' },
    { id: 'b', organizationId: org, name: 'Printer', ip: '10.0.0.9' },
  ]
  state.resources.subnets = [{ id: 'lan', organizationId: org, name: 'LAN', cidr: '10.0.0.0/24', ips: [
    { id: 'reserved', ip: '10.0.0.8', status: 'reserved', notes: 'New office' },
  ] }]
  localStorage.setItem('hexorait_demo_state_v1', JSON.stringify(state))
  const first = await mockApi.request('POST', path)
  assert.equal(first.added, 1)
  assert.equal(first.reservations[0].notes, 'New office')
  assert.equal(first.reservations[0].assetName, 'Server')
  await assert.rejects(mockApi.request('POST', path, { confirmations: ['stale'] }), error => error.status === 409)
  const result = await mockApi.request('POST', path, { confirmations: [first.reservations[0].confirmation] })
  assert.equal(result.updated, 1)
  assert.equal(result.reservations.length, 0)
  assert.equal((await mockApi.request('POST', path)).unchanged, 2)
})
