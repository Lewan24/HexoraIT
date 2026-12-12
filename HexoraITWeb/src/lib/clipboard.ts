export async function copyText(text: string | Promise<string | null>): Promise<boolean> {
  const clipboard = navigator.clipboard

  if (typeof text !== 'string' && clipboard?.write && typeof ClipboardItem === 'function') {
    try {
      // Start the write during the click, while the password request is pending.
      const data = text.then(value => {
        if (value === null) throw new Error('Clipboard text is unavailable')
        return new Blob([value], { type: 'text/plain' })
      })
      void data.catch(() => {})
      await clipboard.write([new ClipboardItem({ 'text/plain': data })])
      return true
    } catch {
      // Some browsers support writeText but reject a deferred ClipboardItem.
    }
  }

  const value = typeof text === 'string' ? text : await text
  if (value === null) return false

  if (clipboard?.writeText) {
    try {
      await clipboard.writeText(value)
      return true
    } catch {
      // Try the legacy copy command when the browser rejects the Clipboard API.
    }
  }

  const focused = document.activeElement
  // Content outside a modal dialog is inert, including an offscreen input.
  const host = Array.from(document.querySelectorAll('dialog:modal')).at(-1) ?? document.body
  const field = document.createElement('textarea')
  field.value = value
  field.readOnly = true
  field.style.cssText = 'position:fixed;top:0;left:0;opacity:0;pointer-events:none;'
  host.append(field)

  try {
    field.select()
    field.setSelectionRange(0, field.value.length)
    if (!document.execCommand('copy')) throw new Error('Clipboard write failed')
    return true
  } finally {
    field.remove()
    if (focused instanceof HTMLElement) focused.focus({ preventScroll: true })
  }
}
