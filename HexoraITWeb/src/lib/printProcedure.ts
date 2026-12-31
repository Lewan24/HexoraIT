import type { KnowledgeArticle } from '../api/types'
import { tr } from '../i18n'

// The offline demo has no PDF service. Print only the visible procedure, without the workspace.
export function printProcedure(article: KnowledgeArticle, state: string) {
  const frame = document.createElement('iframe')
  frame.hidden = true
  document.body.append(frame)
  try {
    const doc = frame.contentDocument!
    doc.title = article.title
    const style = doc.createElement('style')
    style.textContent = '@page { size: A4; margin: 20mm } body { font: 11pt/1.5 sans-serif; color: #233044; overflow-wrap: anywhere } h1, li::marker, small { color: #254d91 } li { padding: 10pt 4pt; border-bottom: 1px solid #d9e1ee; break-inside: avoid } small { display: block }'
    doc.head.append(style)
    const title = doc.createElement('h1')
    title.textContent = article.title
    const list = doc.createElement('ol')
    for (const step of article.steps ?? []) {
      const row = doc.createElement('li')
      row.textContent = step.instruction
      if (step.responsible.trim()) {
        const contact = doc.createElement('small')
        contact.textContent = tr('Contact') + ' · ' + step.responsible
        row.append(contact)
      }
      list.append(row)
    }
    doc.body.append(title, 'HexoraIT · ' + state + ' · v' + (article.version ?? 1), list)
    frame.contentWindow!.print()
  } finally { frame.remove() }
}
