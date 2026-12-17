// Run against the local Vite demo with Playwright available to Node.
import { createRequire } from 'node:module'
import assert from 'node:assert/strict'
import { DEMO_ACCOUNTS, DEMO_STORAGE_KEY } from '../src/demo.ts'

const { chromium, devices } = createRequire(import.meta.url)('playwright')
const base = 'http://127.0.0.1:5187/'
const browser = await chromium.launch({ channel: 'msedge' })
try {
  for (const options of [{ viewport: { width: 1440, height: 900 } }, { ...devices['Pixel 5'], viewport: { width: 360, height: 800 } }]) {
    const context = await browser.newContext(options)
    const page = await context.newPage()
    page.setDefaultTimeout(8000)
    const errors = []
    page.on('pageerror', error => errors.push(error.message))
    const account = options.viewport.width > 768 ? DEMO_ACCOUNTS.admin : DEMO_ACCOUNTS.user
    await page.goto(base)
    await page.locator('input[type=email]').fill(account.email)
    await page.locator('input[type=password]').fill(account.password)
    await page.locator('button[type=submit]').click()
    await page.locator('input[type=password]').waitFor({ state: 'detached' })
    const org = await page.evaluate(key => {
      const data = JSON.parse(localStorage[key])
      const assets = data.resources.assets
      const organizationId = assets[0].organizationId
      data.resources.inventory = [{ id: 'inv1', organizationId, number: 'INV/2026/49', assetIds: ['a1'], name: 'LabDevice', fields: [], quantity: 1 }]
      data.assetLocations = [
        { organizationId, id: 'root', name: 'HQ', path: 'HQ', parentId: null },
        { organizationId, id: 'room', name: 'Lab', path: 'HQ › Lab', parentId: 'root' },
      ]
      Object.assign(assets[0], { locationId: 'room', location: 'HQ › Lab', name: 'LabDevice' })
      localStorage[key] = JSON.stringify(data)
      return organizationId
    }, DEMO_STORAGE_KEY)
    await page.goto(base + '?org=' + org + '&view=assets')
    const button = name => page.getByRole('button', { name })
    const mobile = options.viewport.width < 768
    const header = page.locator('.workspace-header')
    const sidebar = page.locator('aside:visible').filter({ has: page.locator('.sidebar-nav') })
    const openMenu = async () => {
      if (mobile) await button(/^Otwórz menu$|^Open menu$/).click()
      await sidebar.locator('.sidebar-nav').waitFor()
    }
    await openMenu()
    await sidebar.getByRole('button', { name: /^Settings$|^Ustawienia$/ }).waitFor()
    assert.equal(await sidebar.getByRole('button', { name: /Panel administratora|Admin Panel/ }).count(), mobile ? 0 : 1)
    await sidebar.getByRole('button', { name: /^(Add to favorites|Dodaj do ulubionych) · (Stocktake|Inwentaryzacja)$/ }).click()
    const pinned = sidebar.locator('.sidebar-section').first()
    await pinned.getByRole('button', { name: /^Stocktake$|^Inwentaryzacja$/ }).waitFor()
    assert.ok(page.url().includes('view=assets'))
    await page.reload()
    await openMenu()
    await pinned.getByRole('button', { name: /^Stocktake$|^Inwentaryzacja$/ }).click()
    await page.waitForURL(/view=stocktake/)
    await openMenu()
    await pinned.getByRole('button', { name: /^(Remove from favorites|Usuń z ulubionych) · (Stocktake|Inwentaryzacja)$/ }).click()
    assert.equal(await pinned.getByRole('button', { name: /^Stocktake$|^Inwentaryzacja$/ }).count(), 0)
    const manage = sidebar.getByRole('button', { name: /Manage favorites|Zarządzaj ulubionymi/ })
    await manage.click()
    await page.getByText(/Disable favorites|Wyłącz ulubione/).click()
    await sidebar.locator('[aria-label="Ulubione"], [aria-label="Favorites"]').waitFor({ state: 'detached' })
    await manage.click()
    await page.getByText(/Reset favorites|Przywróć domyślne ulubione/).click()
    await pinned.locator('.sidebar-link').first().waitFor()
    if (!mobile) assert.deepEqual(await pinned.locator('.sidebar-link').allTextContents().then(labels => labels.map(s => s.trim())), ['Zadania', 'Operacje i zmiany IT', 'Zasoby', 'Hasła', 'Pliki'])
    await sidebar.getByRole('button', { name: /^Assets$|^Zasoby$/ }).first().click()
    await page.waitForURL(/view=assets/)
    await header.getByText(/User guide|Instrukcja obsługi/).waitFor()
    assert.ok(await header.evaluate(el => el.scrollWidth <= el.clientWidth))
    if (!mobile) {
      await header.getByText(/Ustawienia organizacji|Organization settings/).click()
      await page.getByText(/Dokumentacja PDF organizacji|Organization documentation PDF/).first().waitFor()
      await page.keyboard.press('Escape')
    }
    const branch = page.locator('aside button[aria-expanded]').filter({ has: page.locator('svg') }).and(button(/^HQ$/))
    await branch.click()
    assert.equal(await button(/^Lab\s*1$/).count(), 0)
    await branch.click()
    await button(/^HQ\s*1$/).click()
    await page.locator('h2').filter({ hasText: 'HQ' }).waitFor()
    assert.equal(await page.locator('section input[type=checkbox]:visible').count(), 1)
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    for (const name of [/QR labels PDF|Etykiety QR PDF/, /QR label PDF|Etykieta QR PDF/]) {
      const file = page.waitForEvent('download')
      await button(name).click()
      assert.equal((await file).suggestedFilename(), 'HexoraIT-QR.pdf')
    }
    await page.locator('button:not(.sidebar-link)').filter({ hasText: /^Stocktake$|^Inwentaryzacja$/ }).first().click()
    await page.locator('#stock-title').waitFor()
    const workspace = page.locator('section[aria-labelledby=stock-title]')
    await workspace.getByText(/LabDevice/).first().waitFor()
    const action = name => workspace.getByRole('button', { name }).click()
    const start = async location => {
      await action(/^Start stocktake$|^Rozpocznij inwentaryzację$/)
      const picker = page.locator('dialog[open]')
      await picker.locator('select').selectOption(location)
      await picker.getByRole('button', { name: /Start stocktake|Rozpocznij inwentaryzację/ }).click()
    }
    const finish = page.locator('dialog[open][aria-labelledby=stock-finish]')
    const exit = async () => {
      await action(/^Finish and exit$|^Zatwierdź i wyjdź$/)
      await page.waitForURL(/view=assets/)
      await page.locator('button:not(.sidebar-link)').filter({ hasText: /^Stocktake$|^Inwentaryzacja$/ }).first().click()
    }
    await action(/USB scanner|Czytnik USB/)
    await start('room')
    const other = options.viewport.width > 768 ? await page.context().newPage() : null
    if (other) {
      await other.goto(page.url())
      await other.locator('progress[value="0"]').waitFor()
    }
    const search = workspace.getByRole('searchbox')
    await search.fill('inv/2026/49')
    await workspace.getByText('LabDevice', { exact: true }).waitFor()
    await search.fill('inv/2026/00')
    assert.equal(await workspace.getByText('LabDevice', { exact: true }).count(), 0)
    await search.fill(base + '?view=asset-detail&org=' + org + '&item=a1')
    await search.press('Enter')
    await workspace.locator('progress[value="1"]').waitFor()
    if (other) {
      await other.locator('progress[value="1"]').waitFor({ timeout: 15000 })
      await other.close()
    }
    await finish.getByText(/All devices counted|Inwentaryzacja zakończona/).waitFor()
    await action(/^Return to count$|^Wróć do inwentaryzacji$/)
    await action(/^Pause and exit$|^Przerwij i wyjdź$/)
    await page.reload()
    await page.locator('button:not(.sidebar-link)').filter({ hasText: /^Stocktake$|^Inwentaryzacja$/ }).first().click()
    await workspace.locator('progress[value="1"]').waitFor()
    await exit()
    await start('')
    await action(/^Close stocktake$|^Zakończ inwentaryzację$/)
    await finish.getByText(/Finish early|Zakończyć inwentaryzację wcześniej/).waitFor()
    await exit()
    await action(/^History|^Historia/)
    await workspace.getByText(/Closed manually|Zakończono ręcznie/).click()
    await workspace.locator('select').selectOption({ index: 1 })
    await workspace.getByText(/1 → 0/).first().waitFor()
    assert.ok(await workspace.evaluate(el => el.scrollWidth <= el.clientWidth))
    await action(/^History|^Historia/)
    const roomReport = workspace.getByRole('button').filter({ hasText: /HQ › Lab/ }).filter({ hasText: /Discrepancies · 0|Niezgodności · 0/ })
    await roomReport.waitFor()
    assert.ok(await workspace.evaluate(el => el.scrollWidth <= el.clientWidth))
    assert.equal(await workspace.getByRole('button').filter({ hasText: /#/ }).count(), 2)
    await roomReport.click()
    await action(/^HQ › Lab$/)
    await workspace.getByText('LabDevice', { exact: true }).waitFor()
    await workspace.getByText(/CSV/).waitFor()
    await action(/^Assets$|^Zasoby$/)
    await button(/^HQ\s*1$/).waitFor()
    if (options.viewport.width < 1024 && !await button(/^HQ\s*1$/).isVisible()) await button(/^Locations$|^Lokalizacje$/).click()
    await button(/^Lab\s*1$/).click()
    await button(/^Add Asset$|^Dodaj zasób$/).click()
    await page.locator('select option[value=room]:checked').waitFor({ state: 'attached' })
    await page.keyboard.press('Escape')
    if (options.viewport.width > 768) {
      await button(/^Table$|^Tabela$/).click()
      await page.locator('table:visible').filter({ hasText: 'LabDevice' }).waitFor()
      await button(/^Cards$|^Karty$/).click()
    }
    await button(/LabDevice/).click()
    await page.waitForURL(/view=asset-detail/)
    if (account === DEMO_ACCOUNTS.admin) {
      await page.goto(base + '?view=organization-documentation&org=' + org)
      await page.getByText(/Report sections|Sekcje raportu/).waitFor()
      const group = page.locator('details').filter({ hasText: /Ewidencja zasobów|Asset management/ })
      await group.locator('summary').click()
      assert.ok(await group.locator('input[type=checkbox]').count() >= 2)
      assert.equal(await page.locator('details').filter({ hasText: /diagram/i }).count(), 0)
      await button(/Review scope|Sprawdź zakres/).click()
      await page.getByRole('heading', { name: /Review and generate|Sprawdź i wygeneruj/ }).waitFor()
      await page.locator('.sidebar-link').filter({ hasText: /Stocktake|Inwentaryzacja/ }).click()
      await page.waitForURL(/view=stocktake/)
    }
    assert.deepEqual(errors, [])
    console.log(options.viewport.width, 'OK')
    await context.close()
  }
} finally { await browser.close() }
