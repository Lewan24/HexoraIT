import { filesApi } from '../api/resources'
import type { StoredFile } from '../api/types'

export async function downloadStoredFile(file: StoredFile) {
  const blob = await filesApi.downloadFile(file.id)
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = file.name
  a.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 0)
}
