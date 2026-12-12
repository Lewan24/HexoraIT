type SaveHandle = { createWritable: () => Promise<WritableStream<Uint8Array>> }
type SaveWindow = Window & { showSaveFilePicker?: (options: { suggestedName: string }) => Promise<SaveHandle> }

export async function saveTransfer(name: string, start: () => Promise<Response>, signal: AbortSignal) {
  const picker = window as SaveWindow
  let handle: SaveHandle | undefined
  if (picker.showSaveFilePicker) {
    try { handle = await picker.showSaveFilePicker({ suggestedName: name }) }
    catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return false
      throw error
    }
  }
  if (signal.aborted) return false
  const response = await start()
  if (handle && response.body) {
    await response.body.pipeTo(await handle.createWritable(), { signal })
    return true
  }
  const blob = await response.blob()
  if (signal.aborted) return false
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.download = name
  link.href = url
  link.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000)
  return true
}
