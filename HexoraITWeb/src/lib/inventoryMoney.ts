import { locale } from '../i18n'

export const money = (n: number | null) => n == null ? '—' : n.toLocaleString(locale(), { minimumFractionDigits: 2, maximumFractionDigits: 2 })
