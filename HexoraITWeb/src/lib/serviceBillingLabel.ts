import type { ExternalService } from '../api/types'
import { tr } from '../i18n'

export function billingLabel(service: ExternalService) {
  return service.scheduled && service.billing === 'Other'
    ? tr('Every N days', { days: service.intervalDays }) : tr(service.billing)
}
