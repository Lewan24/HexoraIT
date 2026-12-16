import { useEffect, useState } from 'react'
import { Mail, Phone } from 'lucide-react'
import { http } from '../api/http'
import type { SupportCard } from '../api/roles'
import { tr } from '../i18n'

type Contact = { card?: SupportCard | null; caretaker?: string | null }
const link = 'flex min-h-9 min-w-0 items-center gap-2 rounded-lg px-2 text-xs font-medium text-ink-link hover:bg-navy-700'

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

  return <aside aria-label={tr('Support Contact')} className="max-h-[32dvh] shrink-0 overflow-y-auto border-b border-edge-default bg-navy-800">
    <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-x-4 gap-y-1 px-3 py-2 sm:px-5">
      {(logo || company || caretaker) && <div className="flex min-w-0 flex-1 basis-52 items-center gap-3">
        {logo && <img src={logo} alt="" className="h-11 w-16 shrink-0 rounded-lg bg-white object-contain p-1"/>}
        <div className="min-w-0 wrap-anywhere">
          {company && <h2 className="text-sm font-semibold text-ink-primary">{company}</h2>}
          {caretaker && <p className="text-xs text-ink-secondary">{tr('Caretaker')} · {caretaker}</p>}
        </div>
      </div>}
      {phone && <a className={link} href={'tel:' + phone.replace(/[^+0-9]/g, '')}><Phone size={15} className="shrink-0"/>{phone}</a>}
      {email && <a className={link + ' wrap-anywhere'} href={'mailto:' + email}><Mail size={15} className="shrink-0"/>{email}</a>}
    </div>
  </aside>
}
