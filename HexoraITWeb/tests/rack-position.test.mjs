import test from 'node:test'
import assert from 'node:assert/strict'
import { fitsRackPosition } from '../src/lib/rackPosition.ts'
test('dragging a multi-unit device ignores its own slots and respects panels and cabinet limits', () => {
  const items = [{id:'switch',first:2,height:2},{id:'panel',first:5,height:1}]
  assert.equal(fitsRackPosition(items,'switch',3,2,8),true)
  assert.equal(fitsRackPosition(items,'switch',4,2,8),false)
  assert.equal(fitsRackPosition(items,'switch',8,2,8),false)
  assert.equal(fitsRackPosition(items,'panel',2,1,8),false)
})
