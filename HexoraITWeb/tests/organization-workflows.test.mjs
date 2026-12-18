import { reviewQueue } from '../src/lib/articleReviews.ts'
import assert from 'node:assert/strict'
import test from 'node:test'
import fs from 'node:fs'
import vm from 'node:vm'
import ts from 'typescript'
import { CalendarClock, CreditCard, FileSignature, History, ListPlus, Plus, Server, ShieldAlert, ShieldCheck, Star, Target } from 'lucide-react'
import { contextItem } from '../src/components/ui/contextItems.ts'
import { dashboardDay, deadlineWindow, formatDashboardDay, localDashboardDay } from '../src/lib/dashboardDates.ts'
import { dashboardPositions, dashboardSections, moveDashboardSection, normalizeDashboardLayout } from '../src/lib/dashboardLayout.ts'
import { MODULE_ID } from '../src/lib/permissions.ts'

const clipboardSource = fs.readFileSync(new URL('../src/lib/clipboard.ts', import.meta.url), 'utf8')
  .replace('export async function', 'async function')

function harness(file, component, app, slice = false) {
  let source = fs.readFileSync(new URL(`../src/components/${file}`, import.meta.url), 'utf8')
  if (slice) source = source.slice(source.indexOf(`function ${component}`), source.indexOf('export default function'))
  const parsed = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX)
  for (const node of [...parsed.statements].reverse()) if (ts.isImportDeclaration(node)) source = source.slice(0, node.pos) + source.slice(node.end)
  source = source.replace('export default function', 'function')
  const states = []
  let slot = 0
  if (file === 'PasswordVault.tsx') source = `${clipboardSource}\n${source}`
  const context = {
    React: { createElement: (type, props, ...children) => ({ type, props: { ...props, children } }) },
    contextItem, reviewQueue, dashboardDay, deadlineWindow, formatDashboardDay, localDashboardDay,
    CalendarClock, CreditCard, FileSignature, History, ListPlus, Plus, Server, ShieldAlert, ShieldCheck, Star, Target,
    dashboardSections, normalizeDashboardLayout, MODULE_ID, useDashboardDrag: () => ({}),
    useLocale() {}, tr: value => value, locale: () => 'pl',
    useState(initial) {
      const index = slot++
      if (!(index in states)) states[index] = typeof initial === 'function' ? initial() : initial
      return [states[index], value => { states[index] = typeof value === 'function' ? value(states[index]) : value }]
    },
    useEffect() {}, useCallback: fn => fn, useRef: current => ({ current }), useApp: () => app,
    STRENGTH_STYLES: {}, STRENGTH_BAR: {}, navigator: { clipboard: { writeText: async () => {} } },
    Blob, console, setTimeout: () => 0, clearTimeout() {},
  }
  for (const [, name] of source.matchAll(/<([A-Z]\w*)(?=[\s/>])/g)) context[name] ??= () => null
  vm.createContext(context)
  vm.runInContext(ts.transpileModule(source, { fileName: file, compilerOptions: { jsx: ts.JsxEmit.React, target: ts.ScriptTarget.ES2022 } }).outputText, context)
  return { context, states, render: props => { slot = 0; return context[component](props) } }
}
function nodes(tree) {
  if (!tree || typeof tree !== 'object') return []
  if (Array.isArray(tree)) return tree.flatMap(nodes)
  return [tree, ...nodes(tree.props?.children)]
}
const selected = { id: 'secret', name: 'Entry', username: 'user', category: 'Other', strength: 'strong', tags: [], updatedAt: '' }

test('copy preserves literal quotes without revealing; reveal requires a separate click', async () => {
  const secret = '"literal quotes"\\with/slashes'
  const copied = []
  const result = Promise.withResolvers()
  const h = harness('PasswordVault.tsx', 'PasswordDetail', { canWrite: () => true, revealPassword: () => result.promise }, true)
  h.context.ClipboardItem = class { constructor(data) { this.data = data } }
  let writeStarted = false
  h.context.navigator.clipboard.write = async ([item]) => {
    writeStarted = true
    copied.push(await (await item.data['text/plain']).text())
  }
  const copying = nodes(h.render({ selected })).find(n => n.props?.title === 'Copy password').props.onClick()
  assert.equal(writeStarted, true)
  result.resolve(secret)
  await copying
  assert.deepEqual(copied, [secret])
  assert.equal(h.states[0], null)
  const tree = h.render({ selected })
  assert.ok(!JSON.stringify(tree).includes(secret))
  await nodes(tree).find(n => n.props?.title === 'Reveal').props.onClick()
  assert.equal(h.states[0].value, secret)
})

test('login and password use a focusable field inside the open modal when the Clipboard API is unavailable', async () => {
  const secret = ' pąssword '
  const copied = []
  const h = harness('PasswordVault.tsx', 'PasswordDetail', { canWrite: () => true, revealPassword: async () => secret }, true)
  delete h.context.navigator.clipboard
  let attachedField
  h.context.HTMLElement = class {}
  h.context.document = {
    createElement: () => ({ style: {}, select() {}, setSelectionRange() {}, remove() { attachedField = null } }),
    querySelectorAll: selector => {
      assert.equal(selector, 'dialog:modal')
      return [{ append: field => { attachedField = field } }]
    },
    body: { append: () => { throw Error('Body is inert while the details dialog is open') } },
    execCommand(command) {
      assert.equal(command, 'copy')
      copied.push(attachedField.value)
      return true
    },
  }

  const buttons = nodes(h.render({ selected }))
  await buttons.find(n => n.props?.title === 'Copy username').props.onClick()
  await buttons.find(n => n.props?.title === 'Copy password').props.onClick()
  assert.deepEqual(copied, [selected.username, secret])
  assert.equal(attachedField, null)
  assert.equal(h.states[0], null)
})

test('clipboard failure reports error without success or password reveal', async () => {
  const errors = []
  const h = harness('PasswordVault.tsx', 'PasswordDetail', { canWrite: () => true, revealPassword: async () => 'secret', toast: (...args) => errors.push(args) }, true)
  h.context.navigator.clipboard.writeText = async () => { throw Error('denied') }
  await nodes(h.render({ selected })).find(n => n.props?.title === 'Copy password').props.onClick()
  assert.equal(h.states[0], null)
  assert.equal(h.states[2], null)
  assert.equal(errors[0][1], 'error')
})

const dashboardData = () => ({
  ...Object.fromEntries(['assets', 'contacts', 'licenses', 'knowledgeArticles', 'tasks', 'contracts', 'plans', 'incidents', 'warrantyItems', 'projects'].map(key => [key, []])),
  canRead: () => true,
  canWrite: () => true,
})
const organization = { id: 'org', name: 'Example organization' }

test('dashboard preserves saved order and hidden tiles, moves a tile relative to its target and includes new tiles', () => {
  const defaults = normalizeDashboardLayout()
  assert.deepEqual(defaults.sectionOrder.filter(id => !defaults.hiddenSections.includes(id)),
    ['statistics', 'incidents', 'deadlines', 'reviews', 'tasks', 'audits', 'operations', 'contacts', 'activity'])
  const saved = normalizeDashboardLayout({
    sectionOrder: ['roadmap', 'contacts', 'statistics', 'tasks', 'tasks', 'unknown'],
    hiddenSections: ['contacts', 'my-tasks'], maxItems: 5,
  })
  assert.deepEqual(saved.sectionOrder.slice(0, 4), ['statistics', 'plans', 'contacts', 'tasks'])
  assert.equal(saved.sectionOrder.length, dashboardSections.length)
  assert.deepEqual(saved.hiddenSections, ['tasks', 'contacts'])
  assert.equal(saved.maxItems, 5)
  const moved = moveDashboardSection(saved.sectionOrder, 'audits', 'plans')
  assert.deepEqual(moved.slice(0, 5), ['statistics', 'audits', 'plans', 'contacts', 'tasks'])
  assert.equal(moveDashboardSection(moved, 'audits', 'statistics'), moved)
  assert.deepEqual(normalizeDashboardLayout({ ...saved, sectionOrder: moved }).sectionOrder, moved)
  assert.deepEqual(normalizeDashboardLayout({ sectionOrder: ['incidents', 'tasks', 'deadlines', 'activity'], hiddenSections: ['activity'] }).sectionOrder, dashboardSections)
})

test('dashboard previews four active incidents, prioritizes severity and opens the selected incident', () => {
  const data = dashboardData()
  data.incidents = Array.from({ length: 100 }, (_, i) => ({
    id: String(i), title: 'Incident ' + i,
    status: i === 99 ? 'closed' : 'investigating', severity: i >= 98 ? 'critical' : 'low', occurredAt: '2026-03-20',
  }))
  const h = harness('Dashboard.tsx', 'OrganizationDashboard', data)
  let destination
  const all = nodes(h.render({ organization, navigate: (...args) => { destination = args } }))
  const rows = all.filter(n => n.props?.item?.resource === 'incidents')
  assert.equal(rows.length, 4)
  assert.equal(rows[0].props.title, 'Incident 98')
  rows[0].props.open()
  assert.deepEqual(destination, ['incidents', '98'])
  assert.ok(all.some(n => n.props?.label === 'Active incidents' && n.props.value === 99))
})

test('dashboard stacks in the shortest column and preserves order on a phone', () => {
  const heights = [100, 400, 140, 80, 190, 60]
  assert.deepEqual(dashboardPositions(heights, 2, 16), [
    { column: 0, top: 0 }, { column: 1, top: 0 }, { column: 0, top: 116 },
    { column: 0, top: 272 }, { column: 0, top: 368 }, { column: 1, top: 416 },
  ])
  assert.deepEqual(dashboardPositions(heights, 1, 16).map(slot => slot.top), [0, 116, 532, 688, 784, 990])
})

test('dashboard exposes active drag handles without opening settings and saves the dropped order', async () => {
  const h = harness('Dashboard.tsx', 'OrganizationDashboard', dashboardData())
  h.states[1] = normalizeDashboardLayout()
  h.context.moveDashboardSection = moveDashboardSection
  let dragged
  h.context.useDashboardDrag = move => ({ bindings: id => ({ onPointerDownCapture: () => { dragged = id } }) })
  let saved
  h.context.dashboardApi = { save: async (orgId, layout) => { saved = { orgId, layout } } }
  const all = nodes(h.render({ organization, navigate() {} }))
  assert.equal(all.some(n => n.props?.id === 'dashboard-preferences'), false)
  const statistics = all.find(n => n.props?.['aria-labelledby'] === 'dashboard-statistics')
  const grid = all.find(n => n.type === h.context.DashboardGrid)
  assert.ok(statistics && grid)
  assert.ok(all.indexOf(statistics) < all.indexOf(grid))
  assert.equal(nodes(grid).includes(statistics), false)
  const incidents = all.find(n => n.props?.id === 'incidents')
  const handle = nodes(incidents?.props.reorder).find(n => n.props?.['aria-label'] === 'Drag {{section}}')
  assert.ok(handle)
  assert.equal(handle.props['aria-disabled'], false)
  handle.props.onPointerDownCapture()
  assert.equal(dragged, 'incidents')
  handle.props.onKeyDown({ key: 'ArrowDown', preventDefault() {} })
  await Promise.resolve()
  assert.equal(saved.orgId, organization.id)
  assert.deepEqual(saved.layout.sectionOrder.slice(0, 3), ['statistics', 'deadlines', 'incidents'])
})

test('deadline window includes today and day 30 and excludes inaccessible, undated and inactive records', () => {
  const data = dashboardData()
  const today = localDashboardDay(new Date())
  const date = offset => new Date((today + offset) * 86_400_000).toISOString().slice(0, 10)
  data.canRead = (resource, id) => resource !== 'warranty' && id !== 'denied'
  data.canWrite = resource => resource === 'tasks'
  data.licenses = [
    { id: 'first', name: 'Today', expiryDate: date(0), status: 'active' },
    { id: 'last', name: 'Last day', expiryDate: date(30), status: 'active' },
    { id: 'late', name: 'Outside window', expiryDate: date(31), status: 'active' },
    { id: 'old', name: 'Already expired', expiryDate: date(-1), status: 'expired' },
    { id: 'inactive', name: 'Inactive', expiryDate: date(1), status: 'inactive' },
    { id: 'lifetime', name: 'Perpetual', expiryDate: '0001-01-01', status: 'active' },
    { id: 'denied', name: 'Denied', expiryDate: date(1), status: 'active' },
  ]
  data.warrantyItems = [{ id: 'hidden', name: 'Hidden warranty', warrantyEndDate: date(1) }]
  const h = harness('Dashboard.tsx', 'OrganizationDashboard', data)
  const calls = []
  const all = nodes(h.render({ organization, navigate: (...args) => calls.push(args) }))
  assert.deepEqual(all.filter(n => n.props?.item).map(n => n.props.title), ['Today', 'Last day'])
  assert.ok(all.some(n => n.props?.label === 'Upcoming deadlines' && n.props.value === 2))
  const shortcuts = all.filter(n => n.type === 'button' && ['Log Incident', 'Add Task', 'Add Asset'].includes(n.props.children.at(-1)))
  assert.equal(shortcuts.length, 1)
  shortcuts[0].props.onClick()
  assert.equal(calls[0][0], 'tasks')
  assert.equal(calls[0][2].create, true)
})

test('license key stays masked in the rendered content while copying its exact value', async () => {
  const copied = []
  const h = harness('Licenses.tsx', 'LicenseDetail', { toast() {} })
  h.context.navigator.clipboard.writeText = async value => copied.push(value)
  const license = { id: 'license', name: 'License', category: 'Software', status: 'active', type: 'Perpetual', seats: 0, cost: 0, expiryDate: '2030-01-01', licenseKey: '"actual-key"' }
  const tree = h.render({ license })
  assert.ok(!JSON.stringify(tree).includes(license.licenseKey))
  await nodes(tree).find(n => n.type === 'button' && n.props.children[0] === 'Copy').props.onClick()
  assert.deepEqual(copied, [license.licenseKey])
  assert.equal(h.states[0], false)
})

test('documentation queue orders urgent reviews, includes day 30 and opens only readable articles', () => {
  const data = dashboardData()
  const day = localDashboardDay(new Date())
  data.knowledgeArticles = [-1, 0, 30, 31, -3, -5, 65].map((offset, index) => ({
    id: String(index), title: 'Guide ' + index, updatedAt: '2026-01-01', requiresReview: index === 6,
    state: index === 4 ? 'retired' : 'published', nextReview: new Date((day + offset) * 86400000).toISOString().slice(0, 10),
  }))
  data.canRead = (_, id) => id !== '5'
  let destination
  const tree = harness('Dashboard.tsx', 'OrganizationDashboard', data).render({ organization, navigate: (...args) => { destination = args } })
  const panel = nodes(tree).find(n => n.props?.id === 'reviews')
  const rows = nodes(panel).filter(n => n.props?.item?.resource === 'knowledge')
  assert.deepEqual(rows.map(n => n.props.item.id), ['6', '0', '1', '2'])
  rows[0].props.open()
  assert.deepEqual(destination, ['knowledge', '6'])
})
