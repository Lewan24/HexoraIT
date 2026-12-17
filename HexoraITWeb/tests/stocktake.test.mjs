import test from 'node:test'
import assert from 'node:assert/strict'
import { assetLink, scannedId, result, csv } from '../src/lib/stocktake.ts'

test('QR links contain only workspace identifiers and distinguish devices sharing a ledger number', () => {
  const base = 'https://office.example/app/?view=assets&secret=private#hidden'
  const first = assetLink(base, 'org', 'device-1')
  assert.notEqual(first, assetLink(base, 'org', 'device-2'))
  assert.equal(first, 'https://office.example/app/?view=asset-detail&org=org&item=device-1')
  assert.equal(scannedId(first, base, 'org'), 'device-1')
  assert.equal(scannedId(first, base, 'other'), null)
  assert.equal(scannedId(first.replace('office.', 'unexpected.'), base, 'org'), null)
  assert.equal(scannedId('unrelated', base, 'org'), null)
})

test('stocktake distinguishes presence-only scans and compares stable location IDs', () => {
  const row = { expected: true, locationId: 'old', location: 'A' }
  assert.equal(result(row), 'Missing')
  assert.equal(result({ ...row, seenAt: 'now' }), 'Confirmed')
  assert.equal(result({ ...row, seenAt: 'now', foundId: 'old', found: 'B' }), 'Confirmed')
  assert.equal(result({ ...row, seenAt: 'now', foundId: 'new' }), 'Different location')
  assert.equal(result({ ...row, seenAt: 'now', expected: false }), 'Extra')
})

test('stocktake CSV escapes quotes and neutralizes spreadsheet formulas', () => {
  const data = csv([['Łódź;"A"', ' =123', '+42']])
  assert.ok(data.includes('Łódź;""A""'))
  assert.ok(data.includes("' =123"))
  assert.ok(data.includes("'+42"))
})
