import test from 'node:test'
import assert from 'node:assert/strict'
import { assetHierarchy } from '../src/lib/assetHierarchy.ts'
import { orderRecords } from '../src/lib/recordOrder.ts'

const asset = (id, type, sortIndex, location = 'HQ') => ({ id, type, sortIndex, location })
const mount = (sourceId, targetId) => ({ sourceId, targetId, kind: 'rackMount' })
const host = (sourceId, targetId) => ({ sourceId, targetId, kind: 'runsOn' })
const assets = orderRecords([
  asset('a', 'Rack', 9), asset('b', 'Rack', 8), asset('vm', 'VirtualMachine', 1),
  asset('s1', 'Server', 3), asset('s2', 'Server', 2), asset('c', 'Rack', 10, 'Branch'),
])
const links = [mount('b', 's1'), mount('b', 's2'), host('vm', 's2')]
const ids = rows => rows.map(row => row.asset.id)

test('location and assignments precede manual order, which sorts racks and sibling servers', () => {
  const rows = assetHierarchy(assets, links)
  assert.deepEqual(ids(rows), ['c', 'b', 's2', 'vm', 's1', 'a'])
  assert.deepEqual(rows.map(row => row.depth), [0, 0, 1, 2, 1, 0])
  assert.equal(rows.slice(3)[0].parent.id, 's2')
})

test('filters and missing endpoints never introduce hidden records or orphan indentation', () => {
  const rows = assetHierarchy(assets.filter(a => a.type !== 'Rack'), [...links, host('vm', 'hidden')])
  assert.deepEqual(ids(rows), ['s2', 'vm', 's1'])
  assert.deepEqual(rows.map(row => row.depth), [0, 1, 0])
})

test('physical mounts win, multiple hosts resolve by order and other links do not nest', () => {
  const rows = assetHierarchy(assets, [host('vm', 's1'), host('s2', 'a'), ...links,
    { sourceId: 'a', targetId: 'c', kind: 'dependsOn' }])
  assert.equal(rows.find(row => row.asset.id === 'vm').parent.id, 's2')
  assert.equal(rows.find(row => row.asset.id === 's2').parent.id, 'b')
  assert.equal(rows.find(row => row.asset.id === 'a').depth, 0)
})

test('cyclic assignments cannot duplicate or drop records', () => {
  const rows = assetHierarchy(assets, [host('s1','s2'), host('s2','s1'), host('vm','vm')])
  assert.deepEqual(ids(rows).sort(), assets.map(a => a.id).sort())
})
