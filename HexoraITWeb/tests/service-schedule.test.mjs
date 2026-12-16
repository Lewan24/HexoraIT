import test from 'node:test'
import assert from 'node:assert/strict'
import { nextServiceDate } from '../src/lib/serviceSchedule.ts'

test('monthly confirmations preserve the original day after February', () => {
  assert.equal(nextServiceDate('2024-01-31', 'Monthly', 0), '2024-02-29')
  assert.equal(nextServiceDate('2024-01-31', 'Monthly', 0, '2024-02-29'), '2024-03-31')
})

test('custom intervals advance one outstanding period at a time', () => {
  assert.equal(nextServiceDate('2024-12-25', 'Other', 10, '2025-01-04'), '2025-01-14')
  assert.equal(nextServiceDate('2024-12-25', 'Other', 0), '')
})
