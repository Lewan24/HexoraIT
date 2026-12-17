// Run against the local demo with Playwright available to Node.
import { createRequire } from 'node:module'
import assert from 'node:assert/strict'
import { DEMO_ACCOUNTS, DEMO_STORAGE_KEY } from '../src/demo.ts'

const { chromium } = createRequire(import.meta.url)('playwright')
const browser = await chromium.launch({ channel: 'msedge' })
const base = 'http://127.0.0.1:5187/'
const client = { email: 'portal@example.test', password: 'Local-demo-2026!' }
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
page.setDefaultTimeout(6000)
const errors = []
page.on('pageerror', e => errors.push(e.message))
const button = name => page.getByRole('button', { name })
async function login(account) {
  await page.goto(base)
  await page.locator('input[type=email]').fill(account.email)
  await page.locator('input[type=password]').fill(account.password)
  await page.locator('button[type=submit]').click()
  await page.locator('input[type=password]').waitFor({ state: 'detached' })
}
try {
  await login(DEMO_ACCOUNTS.admin)
  const org = await page.evaluate(key => JSON.parse(localStorage[key]).organizations[0].id, DEMO_STORAGE_KEY)
  await page.goto(base + '?view=settings&org=' + org)
  await button(/Role organizacji|Organization roles/).first().click()
  await button(/Utwórz konto klienta|Create client account/).first().click()
  const form = page.locator('form').filter({ hasText: /Utwórz konto klienta|Create client account/ })
  await form.locator('input[type=email]').fill(client.email)
  await form.getByLabel(/Display name|Nazwa wyświetlana/).fill('Client A')
  await form.locator('input[type=password]').fill(client.password)
  await form.getByRole('checkbox').check()
  await form.getByLabel(/Support team|Firma lub zespół/).fill('Example IT')
  await form.locator('select').selectOption({ index: 1 })
  await form.locator('input[type=tel]').fill('+48 123 456 789')
  await form.locator('input[type=file]').setInputFiles('public/logo/HexoraIT_HexLogoNoBg.png')
  await form.locator('img').waitFor()
  await form.getByRole('button', { name: /Utwórz konto klienta|Create client account/ }).click()
  await page.waitForFunction(key => JSON.parse(localStorage[key]).memberships.some(m => m.supportCard?.logo), DEMO_STORAGE_KEY)
  async function addPhoto(form) {
    const picker = form.locator('input[type=file]')
    await picker.setInputFiles({ name: 'movie.mp4', mimeType: 'video/mp4', buffer: Buffer.from('0000ftypmp42') })
    await form.getByRole('alert').waitFor()
    const logo = 'public/logo/HexoraIT_HexLogoNoBg.png'
    await picker.setInputFiles(Array(6).fill(logo))
    await form.getByText(/up to 5 photos|do 5 zdjęć/).waitFor()
    await picker.setInputFiles([logo, logo])
    const remove = form.getByRole('button', { name: /Remove photo|Usuń zdjęcie/ })
    await remove.nth(1).waitFor()
    await remove.first().click()
    assert.equal(await remove.count(), 1)
    await form.getByRole('button', { name: /Preview photo|Podgląd zdjęcia/ }).first().click()
    await preview()
  }
  async function preview() {
    const lightbox = page.getByRole('dialog', { name: /Podgląd zdjęcia|Preview photo/ })
    await lightbox.waitFor()
    assert.ok(await lightbox.locator('img').evaluate(async img => { await img.decode(); return img.naturalWidth > 0 }))
    await lightbox.getByRole('button', { name: /Close|Zamknij/ }).click()
  }
  await page.goto(base + '?view=tasks&org=' + org)
  await button(/^Add Task$|^Dodaj zadanie$/).first().click()
  const modal = page.locator('div.max-w-lg').filter({ has: page.locator('input[type=file]') }).last()
  await modal.getByPlaceholder(/Replace firewall|oprogramowanie zapory/).fill('Photo test')
  await addPhoto(modal)
  await modal.getByRole('button', { name: /^Add Task$|^Dodaj zadanie$/ }).click()
  await page.getByText('Photo test', { exact: false }).first().waitFor()
  await page.reload()
  await button(/Photo test/).filter({ hasText: 'Photo test' }).first().click()
  await button(/Preview photo|Podgląd zdjęcia/).first().click()
  await preview()
  await page.evaluate(key => {
    const data = localStorage[key]
    localStorage.clear()
    localStorage[key] = data
  }, DEMO_STORAGE_KEY)
  await page.setViewportSize({ width: 360, height: 800 })
  await login(client)
  await page.getByText('Example IT').waitFor()
  await page.getByRole('heading', { name: /My reports|Moje zgłoszenia/ }).waitFor()
  const card = page.locator('.client-contact')
  const reports = page.locator('main .workspace-page')
  for (const width of [1440, 1024, 768, 360]) {
    await page.setViewportSize({ width, height: width === 360 ? 640 : 800 })
    await card.locator('img').evaluate(img => img.decode())
    const box = await card.boundingBox()
    const content = await reports.boundingBox()
    if (width >= 1024) assert.ok(box.x >= content.x + content.width - 1)
    else assert.ok(box.y + box.height <= content.y + 1)
    assert.ok(await card.evaluate(el => el.scrollWidth <= el.clientWidth && el.scrollHeight <= el.clientHeight + 1))
    assert.ok(await page.locator('main').evaluate(el => el.scrollWidth <= el.clientWidth))
  }
  assert.equal(await page.locator('a[href^="tel:"]').count(), 1)
  assert.ok(await page.locator('main').evaluate(el => el.scrollWidth <= el.clientWidth))
  await page.locator('main').getByRole('button', { name: /Zgłoś problem|Report a problem/ }).click()
  const dialog = page.locator('dialog[open]')
  await dialog.locator('input:not([type=file])').fill('Printer 42')
  await dialog.locator('textarea').fill('No paper')
  await addPhoto(dialog)
  await dialog.getByRole('button', { name: /Wyślij zgłoszenie|Submit report/ }).click()
  await page.getByText('Printer 42').click()
  await button(/Preview photo|Podgląd zdjęcia/).scrollIntoViewIfNeeded()
  await button(/Preview photo|Podgląd zdjęcia/).click()
  await preview()
  await button(/Edytuj zgłoszenie|Edit report/).click()
  await dialog.locator('input:not([type=file])').fill('Printer 43')
  await dialog.getByRole('button', { name: /Zapisz zmiany|Save Changes/ }).click()
  await page.getByText('Printer 43').waitFor()
  await button(/Preview photo|Podgląd zdjęcia/).scrollIntoViewIfNeeded()
  await button(/Preview photo|Podgląd zdjęcia/).click()
  await preview()
  await button(/Edytuj zgłoszenie|Edit report/).click()
  await page.evaluate(key => {
    const data = JSON.parse(localStorage[key])
    data.resources.tasks.find(t => t.title === 'Printer 43').assignee = 'Caretaker'
    localStorage[key] = JSON.stringify(data)
  }, DEMO_STORAGE_KEY)
  await dialog.locator('input:not([type=file])').fill('Late edit')
  await dialog.getByRole('button', { name: /Zapisz zmiany|Save Changes/ }).click()
  await dialog.getByRole('alert').waitFor()
  await page.keyboard.press('Escape')
  await page.getByText(/Po przyjęciu zgłoszenia|Editing is locked/).waitFor()
  assert.equal(await page.locator('main details').count(), 1)
  assert.equal(await button(/Edytuj zgłoszenie|Edit report/).count(), 0)
  const contact = page.locator('aside').filter({ hasText: 'Example IT' })
  await page.getByRole('button', { name: /Instrukcja obsługi|User guide/ }).click()
  await page.waitForURL(/view=help/)
  await contact.waitFor()
  const top = (await contact.boundingBox()).y
  await page.locator('main').evaluate(el => { el.scrollTop = el.scrollHeight })
  assert.equal((await contact.boundingBox()).y, top)
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.evaluate(key => {
    const data = JSON.parse(localStorage[key])
    const member = data.memberships.find(m => m.supportCard)
    member.supportCard.caretakerId = 'removed'
    localStorage[key] = JSON.stringify(data)
    window.dispatchEvent(new Event('focus'))
  }, DEMO_STORAGE_KEY)
  await contact.getByText(/Opiekun|Caretaker/).waitFor({ state: 'detached' })
  await contact.locator('a[href^="mailto:"]').waitFor()
  for (const card of [{ company: '  ', email: '', phone: '' }, null]) {
    await page.evaluate(({ key, card }) => {
      const data = JSON.parse(localStorage[key])
      data.memberships.find(m => m.supportCard).supportCard = card
      localStorage[key] = JSON.stringify(data)
      window.dispatchEvent(new Event('focus'))
    }, { key: DEMO_STORAGE_KEY, card })
    await page.locator('aside[aria-label="Kontakt do pomocy technicznej"],aside[aria-label="Support Contact"]').waitFor({ state: 'detached' })
  }
  assert.deepEqual(errors, [])
  console.log('Client support card, submission, update and assignment conflict OK')
} catch (error) {
  console.error((await page.locator('body').innerText()).slice(-900), errors)
  throw error
} finally { await browser.close() }
