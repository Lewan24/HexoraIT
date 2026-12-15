import type { ArticleSettings, KnowledgeArticle } from '../api/types'

export function reviewStatus(article: KnowledgeArticle, today: number, window = 30) {
  if (article.state === 'retired' || article.state === 'draft') return
  if (article.state === 'pending') return 'Awaiting approval'
  if (article.requiresReview) return 'Linked device changed'
  if (!article.nextReview) return
  const days = Date.parse(article.nextReview) / 86400000 - today
  if (days < 0) return 'Overdue'
  if (days === 0) return 'Due today'
  if (days <= window) return 'Upcoming review'
  return undefined
}

export function reviewQueue(articles: KnowledgeArticle[], today: number, window = 30) {
  const priority = ['Linked device changed', 'Overdue', 'Due today', 'Awaiting approval', 'Upcoming review']
  return articles.flatMap(article => {
    const status = reviewStatus(article, today, window)
    return status ? [{ article, status, rank: priority.indexOf(status) }] : []
  }).sort((a, b) => a.rank - b.rank || (a.article.nextReview ?? '').localeCompare(b.article.nextReview ?? ''))
}

export function articleSettings(a?: KnowledgeArticle, draft = false): ArticleSettings {
  return { owner: a?.owner ?? '', reviewDays: a?.reviewDays ?? null, nextReview: a?.nextReview ?? null,
    steps: a?.steps ?? [], reason: '', changeToken: a?.changeToken, draft: draft || a?.state === 'draft' || a?.state === 'pending' }
}
