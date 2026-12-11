export const PASSWORD_CATEGORIES = [
  'Cloud', 'Hypervisor', 'Network', 'Active Directory', 'Storage', 'Database', 'Application',
  'Operating System', 'Email', 'VPN', 'Wi-Fi', 'Service Account', 'API Token', 'Backup', 'Security',
  'Domain & DNS', 'DevOps', 'Remote Access', 'Other',
]

export const MAX_IMPORT_ENTRIES = 5000

export interface ParsedPassword {
  name: string
  username: string
  password: string
  row: number
  folderPath?: string[]
}

export interface PasswordImportEntry extends Omit<ParsedPassword, 'row'> {
  category: string
  replaceId?: string
  expectedUpdatedAt?: string
  expectedTitleCount?: number
  folderId?: string | null
}

export const passwordTitle = (name: string) => name.trim().normalize().toLowerCase()
export const passwordImportKey = (name: string, path: string[]) =>
  JSON.stringify([...path.map(passwordTitle), passwordTitle(name)])

function object(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {}
}

function folderPath(value: string) {
  if (!value.trim()) return []
  return value.split('/').map(part => part.trim())
}

function validFolderPart(value: string) {
  return value.length > 0 && value.length <= 200 && ![...value].some(character => {
    const code = character.charCodeAt(0)
    return code < 32 || (code >= 127 && code <= 159)
  })
}

export function parsePasswordFile(contents: string, format: 'json' | 'txt' | 'csv') {
  const entries: ParsedPassword[] = []
  const invalidRows: number[] = []
  let skipped = 0

  function add(row: number, title: unknown, username: unknown, password: unknown, path: string[] = []) {
    const name = typeof title === 'string' ? title.trim() : ''
    if (!name || name.length > 200 || name.includes('\0') ||
        typeof username !== 'string' || username.length > 500 || username.includes('\0') ||
        typeof password !== 'string' || !password || password.length > 10000 ||
        path.length > 32 || !path.every(validFolderPart)) {
      invalidRows.push(row)
      return
    }
    entries.push({ name, username, password, row, ...(path.length > 0 && { folderPath: path }) })
  }

  contents = contents.replace(/^\uFEFF/, '')
  if (format === 'json') {
    let data: Record<string, unknown>
    try { data = object(JSON.parse(contents)) }
    catch { throw new Error('Select a valid Bitwarden JSON export.') }
    if (data.encrypted === true) throw new Error('Select an unencrypted Bitwarden JSON export.')
    if (!Array.isArray(data.items)) throw new Error('Select a valid Bitwarden JSON export.')
    const folders = new Map<string, string>()
    for (const raw of Array.isArray(data.folders) ? data.folders : []) {
      const folder = object(raw)
      if (typeof folder.id === 'string' && typeof folder.name === 'string') folders.set(folder.id, folder.name)
    }
    data.items.forEach((raw: unknown, index: number) => {
      const item = object(raw)
      const login = object(item.login)
      if (item.type !== 1 || login.password == null || login.password === '') {
        skipped++
        return
      }
      const path = typeof item.folderId === 'string' && item.folderId ? folders.get(item.folderId) : ''
      if (path === undefined) invalidRows.push(index + 1)
      else add(index + 1, item.name, login.username ?? '', login.password, folderPath(path))
    })
  } else if (format === 'csv') {
    const [header, ...rows] = readCsv(contents)
    if (!header) throw new Error('Select a valid Bitwarden CSV export.')
    const columns = ['folder', 'type', 'name', 'login_username', 'login_password'].map(name => header.indexOf(name))
    if (columns.some(index => index < 0)) throw new Error('Select a valid Bitwarden CSV export.')
    rows.forEach((fields, index) => {
      if (fields.length === 1 && fields[0] === '') return
      if (fields.length !== header.length) {
        invalidRows.push(index + 2)
        return
      }
      const [folder, type, name, username, password] = columns.map(column => fields[column])
      if (type !== 'login' || !password) skipped++
      else add(index + 2, name, username, password, folderPath(folder ?? ''))
    })
  } else {
    contents.split(/\r\n|\n|\r/).forEach((line, index) => {
      if (!line.trim()) return
      const tabs = line.split('\t')
      if (tabs.length === 4) {
        add(index + 1, tabs[1], tabs[2], tabs[3], folderPath(tabs[0] ?? ''))
        return
      }
      const fields = line.trim().match(/^(.+?)\s+(\S+)\s+(\S+)$/u)
      if (fields) add(index + 1, fields[1], fields[2], fields[3])
      else invalidRows.push(index + 1)
    })
  }

  if (entries.length > MAX_IMPORT_ENTRIES) throw new Error('A file can contain up to 5,000 passwords.')
  return { entries, invalidRows, skipped }
}

function readCsv(contents: string) {
  const rows: string[][] = []
  let row: string[] = []
  let value = ''
  let quoted = false
  let closed = false
  for (let index = 0; index < contents.length; index++) {
    const character = contents[index]
    if (quoted) {
      if (character !== '"') value += character
      else if (contents[index + 1] === '"') { value += '"'; index++ }
      else { quoted = false; closed = true }
    } else if (character === ',' || character === '\r' || character === '\n') {
      row.push(value)
      value = ''
      closed = false
      if (character !== ',') {
        rows.push(row)
        row = []
        if (character === '\r' && contents[index + 1] === '\n') index++
      }
    } else if (character === '"' && !value && !closed) {
      quoted = true
    } else if (closed || character === '"') {
      throw new Error('Select a valid Bitwarden CSV export.')
    } else {
      value += character
    }
  }
  if (quoted) throw new Error('Select a valid Bitwarden CSV export.')
  if (row.length || value || closed) rows.push([...row, value])
  return rows
}
