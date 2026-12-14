// Run against the local Vite demo with Playwright available to Node.
import { createRequire } from 'node:module'
import assert from 'node:assert/strict'
import { DEMO_ACCOUNTS, DEMO_STORAGE_KEY } from '../src/demo.ts'

const { chromium, devices } = createRequire(import.meta.url)('playwright')
const base = 'http://127.0.0.1:5187/'
const browser = await chromium.launch({ channel: 'msedge' })
try {
  for (const options of [{ viewport: { width: 1440, height: 900 } }, { ...devices['Pixel 5'], viewport: { width: 360, height: 800 } }]) {
    const page = await browser.newPage(options)
    page.setDefaultTimeout(8000)
    const errors = []
    page.on('pageerror', error => errors.push(error.message))
    await page.goto(base)
    await page.locator('input[type=email]').fill(DEMO_ACCOUNTS.user.email)
    await page.locator('input[type=password]').fill(DEMO_ACCOUNTS.user.password)
    await page.locator('button[type=submit]').click()
    await page.locator('input[type=password]').waitFor({ state: 'detached' })
    const org = await page.evaluate(key => {
      const data = JSON.parse(localStorage[key])
      const assets = data.resources.assets
      for (let i = 3; i <= 6; i++) assets.push({ ...assets[1], id: 'a' + i, name: 'EXTRA' + i })
      localStorage[key] = JSON.stringify(data)
      return assets[0].organizationId
    }, DEMO_STORAGE_KEY)

    const open = (id, section = 'related') => page.goto(base + '?org=' + org + '&view=asset-detail&item=' + id + '&section=' + section)
    for (const [id, title, record] of [['a1', /Gwarancja.*HV-01|Warranty.*HV-01/, 'w1'], ['a2', /Upgrade access switches/, 'pl1']]) {
      await open(id)
      const tile = page.getByRole('button', { name: title })
      await tile.waitFor()
      assert.equal(await page.getByText(/^EXTRA/).count(), 0)
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
      await tile.click()
      await page.waitForURL(url => url.searchParams.get('record') === record)
      if (record === 'pl1') await page.locator('input[value="Upgrade access switches"]').waitFor()
      else await page.getByText('Demo Hardware', { exact: true }).last().waitFor()
      const [asset] = await Promise.all([
        page.waitForEvent('popup'),
        page.getByRole('link', { name: id === 'a1' ? /HV-01/ : /FW-EDGE/ }).click(),
      ])
      await asset.getByRole('heading', { name: id === 'a1' ? 'HV-01' : 'FW-EDGE' }).waitFor()
      assert.equal(new URL(asset.url()).searchParams.get('item'), id)
      await asset.close()
      await page.goBack()
      await tile.waitFor()
      await page.reload()
      await tile.waitFor()
    }
    for (const [kind, name] of [['incident', /Zarejestruj incydent|Log Incident/], ['task', /Dodaj zadanie|Add Task/]]) {
      await open('a1')
      const action = page.getByRole('button', { name })
      await action.click()
      const title = 'QA asset ' + kind
      await page.locator('input:focus').fill(title)
      if (kind === 'task') await page.locator('input[type=date]').fill('2027-01-01')
      assert(await page.getByRole('checkbox', { name: /HV-01/ }).isChecked())
      await page.getByRole('checkbox', { name: /FW-EDGE/ }).check()
      await action.last().click()
      const tile = page.getByRole('button', { name: new RegExp(title) })
      await tile.waitFor()
      await open('a2')
      await tile.click()
      await page.getByRole('link', { name: /HV-01/ }).waitFor()
      await page.getByRole('link', { name: /FW-EDGE/ }).waitFor()
    }
    await open('a3')
    await page.getByText(/Nie znaleziono wpisów|No records found/).waitFor()
    await open('a3', 'history')
    await page.locator('button[aria-pressed=true]').filter({ hasText: /Przegląd|Overview/ }).waitFor()
    assert.deepEqual(errors, [])
    console.log('Asset details passed', options.viewport.width)
    await page.close()
  }
} finally {
  await browser.close()
}
