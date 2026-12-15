import assert from 'node:assert/strict'
import test from 'node:test'
import { readFile } from 'node:fs/promises'
import ts from 'typescript'

const read = path => readFile(new URL(path, import.meta.url), 'utf8')
const configSource = await read('../config.ts')
const compiledConfig = ts.transpileModule(configSource.replaceAll('import.meta.env.DEV', 'true'), {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ESNext },
}).outputText
globalThis.window = { __ENV__: {} }
const { normalizeApiBaseUrl } = await import(`data:text/javascript;base64,${Buffer.from(compiledConfig).toString('base64')}`)

test('runtime API configuration accepts only normalized HTTP(S) or root-relative locations', () => {
  assert.equal(normalizeApiBaseUrl(' https://api.example.test/api/ '), 'https://api.example.test/api')
  assert.equal(normalizeApiBaseUrl('/api/'), '/api')
  assert.throws(() => normalizeApiBaseUrl('javascript:alert(1)'), /HTTP or HTTPS/)
  assert.throws(() => normalizeApiBaseUrl('not a URL'), /absolute HTTP/)
})

test('runtime configuration is present locally and mandatory in the container', async () => {
  const [index, defaultEnvironment, entrypoint, dockerfile, vite] = await Promise.all([
    read('../index.html'), read('../public/env.js'), read('../docker-entrypoint.sh'),
    read('../Dockerfile'), read('../vite.config.ts'),
  ])
  assert.match(index, /<head>[\s\S]*<script src="\/env\.js"><\/script>[\s\S]*<\/head>/)
  assert.ok(index.indexOf('/env.js') < index.indexOf('type="module"'))
  assert.match(defaultEnvironment, /window\.__ENV__/)
  assert.match(entrypoint, /HEXORAIT_API_BASE_URL is required/)
  assert.match(dockerfile, /RUN npm ci/)
  assert.match(vite, /process\.env\.HOST \?\? ["']127\.0\.0\.1["']/)
})

test('camera is limited to the main application origin', async () => {
  const nginx = await read('../nginx.conf')
  assert.match(nginx, /camera=\(self\), microphone=\(\), geolocation=\(\)/)
  for (const route of ['location ^~ /audit-studio/', 'location = /share']) {
    assert.match(nginx.split(route)[1].split('}')[0], /camera=\(\)/)
  }
})

test('file write controls and client-side upload limits follow backend permissions', async () => {
  const explorer = await read('../src/components/FileExplorer.tsx')
  assert.match(explorer, /MAX_UPLOAD_BYTES = 8 \* 1024 \* 1024 \* 1024/)
  assert.match(explorer, /MAX_FILES_PER_BATCH = 20/)
  assert.match(explorer, /const canCreate = canWrite\('files'\)/)
  assert.match(explorer, /canWrite\('files', file\.id\)/)
  assert.match(explorer, /disabled=\{uploading \|\| !canCreate\}/)
  assert.match(explorer, /maxLength=\{renameTarget\.type === 'folder' \? 200 : networkProjects \? 240 : 260\}/)
})

test('large feature screens are loaded on demand and the XLSX exception stays bounded', async () => {
  const [app, vite, preview] = await Promise.all([
    read('../src/App.tsx'),
    read('../vite.config.ts'),
    read('../src/components/FilePreviewModal.tsx'),
  ])

  for (const screen of ['FileExplorer', 'Settings', 'UserGuide']) {
    assert.match(app, new RegExp(`const ${screen} = lazy\\(\\(\\) => import\\('./components/${screen}'\\)\\)`))
    assert.doesNotMatch(app, new RegExp(`import ${screen} from`))
  }
  assert.match(app, /<Suspense /)
  assert.match(preview, /await import\(['"]exceljs['"]\)/)
  assert.match(preview, /await import\(['"]docx-preview['"]\)/)
  assert.match(vite, /chunkSizeWarningLimit:\s*1000/)
})
