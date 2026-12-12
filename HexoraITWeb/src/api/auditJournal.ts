import { http, qs } from './http'

export interface AuditActivity {
  sequence: number
  at: string
  actorId?: string
  actor?: string
  resourceId?: string
  publicLinkId?: string
  operation: string
  outcome: string
  statusCode: number
  hash: string
}

interface ChainCheck {
  valid: boolean
  checked: number
  retainedThrough: number
  anchorHash: string
  headHash: string
}

const path = (org: string, audit: string) => `/organizations/${org}/audit-history/${audit}/activity`
export const auditJournalApi = {
  entries: (org: string, audit: string, operation: string, outcome: string, before?: number) =>
    http.get<{ items: AuditActivity[]; next?: number }>(path(org, audit) + qs({ operation, outcome, before: before ? String(before) : null })),
  verify: (org: string, audit: string) => http.get<ChainCheck>(path(org, audit) + '/verify'),
}
