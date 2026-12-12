import assert from 'node:assert/strict'
import test from 'node:test'
import { changeWorkspaceLocation, readWorkspaceView, openWorkspacePanel, closeWorkspacePanel,
  updateWorkspaceParams, workspaceViews } from '../src/lib/workspaceHistory.ts'

test('workspace URLs resolve all modules, preserve the Studio path and use a safe view fallback', () => {
  for (const view of workspaceViews.filter(view => view !== 'audit-studio')) {
    assert.equal(readWorkspaceView(new URL(`https://test.local/hexora/?view=${view}`), '/hexora/audyt', 'home'), view)
  }
  assert.equal(readWorkspaceView(new URL('https://test.local/hexora/audyt/?org=example'), '/hexora/audyt', 'home'), 'audit-studio')
  assert.equal(readWorkspaceView(new URL('https://test.local/hexora/?view=audit-history&org=example&audit=sample'), '/hexora/audyt', 'home'), 'audits')
  assert.equal(readWorkspaceView(new URL('https://test.local/hexora/?view=unknown'), '/hexora/audyt', 'reports'), 'reports')
})

test('folder navigation pushes history, duplicate URLs stay put and a directly opened panel closes in place', () => {
  const steps = []
  const window = new EventTarget()
  window.location = new URL('https://test.local/?view=passwords&org=sample')
  window.history = {
    state: null,
    pushState(state, _title, url) { this.state = state; window.location = url; steps.push('push') },
    replaceState(state, _title, url) { this.state = state; window.location = url; steps.push('replace') },
    back() { steps.push('back') },
  }
  globalThis.window = window
  try {
    updateWorkspaceParams({ folder: 'nested' })
    changeWorkspaceLocation(new URL(window.location))
    assert.equal(window.location.searchParams.get('org'), 'sample')
    openWorkspacePanel('password', 'entry')
    closeWorkspacePanel('password')
    window.history.state = null
    closeWorkspacePanel('password')
    assert.equal(window.location.searchParams.get('password'), null)
    assert.equal(window.location.searchParams.get('folder'), 'nested')
    assert.deepEqual(steps, ['push', 'push', 'back', 'replace'])
  } finally { delete globalThis.window }
})
