import { useEffect, useState } from 'react'
import { Headphones, Mail, Phone } from 'lucide-react'
import { http } from '../api/http'
import type { SupportCard } from '../api/roles'
import { tr } from '../i18n'

type Contact = { card?: SupportCard | null; caretaker?: string | null }
const link = 'flex min-h-10 min-w-0 items-center gap-2 rounded-lg border px-3 py-2 text-sm font-medium wrap-anywhere motion-safe:transition-colors'

export default function ClientContact({ org }: { org: string }) {
  const [contact, setContact] = useState<Contact>()
  useEffect(() => {
    let request = 0
    async function refresh() {
      const current = ++request
      try {
        const value = await http.get<Contact>('/organizations/' + org + '/reports/portal?part=contact')
        if (current === request) setContact(value)
      } catch {
        if (current === request) setContact(undefined)
      }
    }
    void refresh()
    window.addEventListener('focus', refresh)
    return () => { request++; window.removeEventListener('focus', refresh) }
  }, [org])

  const card = contact?.card
  const company = card?.company?.trim()
  const caretaker = contact?.caretaker?.trim()
  const logo = card?.logo?.trim()
  const phone = card?.phone?.trim()
  const email = card?.email?.trim()
  if (!card || !(company || caretaker || logo || phone || email)) return null

  return <aside aria-label={tr('Support Contact')} className="client-contact">
    <div className="overflow-hidden rounded-2xl border border-blue-500/30 bg-navy-800 text-ink-primary shadow-lg">
      <div className="flex items-center gap-2 border-b border-blue-500/15 bg-blue-500/10 px-4 py-2 text-xs font-semibold text-ink-link lg:px-5 lg:py-3">
        <Headphones size={17} aria-hidden="true"/>{tr('Support Contact')}
      </div>
      <div className="space-y-3 p-3 lg:space-y-5 lg:p-5">
        {(logo || company || caretaker) && <div className="flex items-center gap-3 lg:flex-col lg:items-stretch lg:gap-4">
          {logo && <div className="grid h-14 w-20 shrink-0 place-items-center rounded-xl bg-white p-2 lg:h-28 lg:w-full lg:p-3">
            <img src={logo} alt="" className="h-full min-h-0 w-full object-contain"/>
          </div>}
          <div className="min-w-0 space-y-1 wrap-anywhere lg:space-y-4">
            {company && <h2 className="text-base font-semibold leading-tight lg:text-xl">{company}</h2>}
            {caretaker && <p className="text-sm text-ink-primary lg:border-t lg:border-edge-default lg:pt-4">
              <span className="mr-1 text-xs text-ink-muted lg:mb-1 lg:block">{tr('Caretaker')}</span>
              <span className="font-medium">{caretaker}</span>
            </p>}
          </div>
        </div>}
        {(phone || email) && <div className="flex flex-wrap gap-2 lg:flex-col">
          {phone && <a className={link + ' flex-auto border-blue-500 bg-blue-600 text-white hover:bg-blue-500'} href={'tel:' + phone.replace(/[^+0-9]/g, '')}>
            <Phone size={16} className="shrink-0"/>{phone}
          </a>}
          {email && <a className={link + ' flex-auto border-edge-default text-ink-link hover:bg-navy-700'} href={'mailto:' + email}>
            <Mail size={16} className="shrink-0"/>{email}
          </a>}
        </div>}
      </div>
    </div>
  </aside>
}
