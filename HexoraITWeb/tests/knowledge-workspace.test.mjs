import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import vm from 'node:vm'
import ts from 'typescript'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

const read = path => readFileSync(new URL('../src/' + path, import.meta.url), 'utf8')
const compile = source => ts.transpileModule(source, {
  compilerOptions: { target: ts.ScriptTarget.ESNext, module: ts.ModuleKind.ESNext, jsx: ts.JsxEmit.React },
}).outputText.replace(/^import .*$/gm, '').replace(/export (default )?/g, '')

const oldArticle = {
  id: 'legacy-id',
  title: 'Switch setup',
  category: 'Network',
  content: '# Configure the switch\n**Keep backups**\n<script>alert(1)</script>',
  tags: ['switch', 'network'],
  updatedAt: '2024-01-15T00:00:00Z',
  starred: true,
}

function workspace({ selectedId = null, writable = false } = {}) {
  const icon = () => null
  const context = vm.createContext({
    React,
    useEffect: React.useEffect,
    useState: React.useState,
    useRef: React.useRef,
    tr: key => key,
    locale: () => 'en-US',
    useLocale() {},
    useApp: () => ({ knowledgeArticles: [oldArticle], canWrite: () => writable }),
    useWorkspaceRecord: () => ({ selectedId }),
    useContextActions: () => () => {},
    useDialogFocus: React.useRef,
    contextItem: () => ({}),
    ContextCommand: icon,
    ContextDelete: icon,
    RecordIndex: icon,
    BookOpen: icon,
    Ellipsis: icon,
    Loader2: icon,
    Plus: icon,
    Search: icon,
    Star: icon,
    X: icon,
  })
  vm.runInContext(compile(read('lib/markdown.tsx')), context)
  vm.runInContext(compile(read('components/KnowledgeBase.tsx')), context)
  return renderToStaticMarkup(React.createElement(context.KnowledgeBase))
}

test('existing articles render as cards with category, tags, date and a compact Markdown excerpt', () => {
  const markup = workspace()
  assert.match(markup, /<h2[^>]*>.*Switch setup.*<\/h2>/)
  assert.match(markup, /Configure the switch/)
  assert.match(markup, /<strong[^>]*>Keep backups<\/strong>/)
  assert.match(markup, /<time dateTime="2024-01-15T00:00:00Z">/)
  assert.match(markup, /aria-label="Category"/)
  assert.match(markup, /aria-label="Sort by"/)
  assert.doesNotMatch(markup, /role="dialog"|New Article|<script>/)
})

test('an existing article URL opens the full dialog and permissions gate editing', () => {
  const readonly = workspace({ selectedId: oldArticle.id })
  assert.match(readonly, /role="dialog" aria-modal="true" aria-labelledby="knowledge-dialog-title"/)
  assert.match(readonly, /<h1[^>]*>Configure the switch<\/h1>/)
  assert.doesNotMatch(readonly, />Edit<\/button>|>Delete<\/button>/)
  const writer = workspace({ selectedId: oldArticle.id, writable: true })
  assert.match(writer, />Edit<\/button>/)
  assert.match(writer, />Delete<\/button>/)
})
