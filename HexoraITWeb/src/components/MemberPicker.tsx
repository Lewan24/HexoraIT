import { useEffect, useId, useRef, useState } from 'react'
import { Check, ChevronDown, Search, X } from 'lucide-react'
import { organizationsApi } from '../api/resources'
import type { OrgMember } from '../api/types'
import { tr } from '../i18n'

type Person = Pick<OrgMember, 'userId' | 'displayName' | 'email'>

export function matchesPerson(person: Person, query: string) {
  const normalize = (text: string) => text.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replaceAll('ł', 'l')
  const values = normalize(person.displayName + ' ' + person.email)
  return normalize(query.trim()).split(/\s+/).every(word => values.includes(word))
}

export function PersonPicker({ people, selected, choose, label, disabled, required }: {
  people: Person[]; selected?: Person; choose: (person?: Person) => void; label: string; disabled?: boolean; required?: boolean
}) {
  const id = useId()
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState(false)
  const [index, setIndex] = useState(0)
  const input = useRef<HTMLInputElement>(null)
  const options = people.filter(p => matchesPerson(p, query))
  const active = options[index]
  const select = (person: Person) => {
    choose(person)
    setOpen(false)
    setQuery('')
    setIndex(0)
  }
  useEffect(() => {
    if (open) document.getElementById(id + '-' + index)?.scrollIntoView({ block: 'nearest' })
  }, [open, index, id])

  return <div className="min-w-0 space-y-1.5" onBlur={e => {
    if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false)
  }}>
    <label htmlFor={id} className="block text-xs font-medium text-ink-secondary">{label}</label>
    <div className="flex items-center gap-2 rounded-xl border border-edge-default bg-navy-900 px-3 focus-within:border-blue-400 focus-within:ring-2 focus-within:ring-blue-500/25">
      <Search size={16} className="shrink-0 text-ink-muted"/>
      <input ref={input} id={id} role="combobox" aria-expanded={open} aria-controls={id + '-list'}
        aria-activedescendant={open && active ? id + '-' + index : undefined} aria-autocomplete="list"
        autoComplete="off" disabled={disabled} required={required} placeholder={tr('Search by name or email')}
        className="min-w-0 flex-1 bg-transparent py-2.5 text-sm text-ink-primary outline-none! placeholder:text-ink-muted"
        value={selected ? selected.displayName + ' · ' + selected.email : query}
        onFocus={e => { setOpen(true); if (selected) e.target.select() }}
        onClick={e => { setOpen(true); if (selected) e.currentTarget.select() }}
        onChange={e => {
          const value = e.target.value
          setQuery(value); setIndex(0); setOpen(true)
          const exact = people.find(p => p.email.toLowerCase() === value.trim().toLowerCase())
          if (exact) select(exact)
          else choose()
        }}
        onKeyDown={e => {
          if (e.key === 'Escape' && open) { e.preventDefault(); e.stopPropagation(); setOpen(false) }
          if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            e.preventDefault(); setOpen(true)
            setIndex(!open ? 0 : Math.max(0, Math.min(options.length - 1, index + (e.key === 'ArrowDown' ? 1 : -1))))
          }
          if (e.key === 'Enter' && open) { e.preventDefault(); if (active) select(active) }
        }}/>
      {(query || selected) && <button type="button" disabled={disabled} aria-label={tr('Clear selection')}
        onClick={() => { choose(); setQuery(''); setIndex(0); input.current?.focus(); setOpen(true) }}><X size={16}/></button>}
      <button type="button" disabled={disabled} aria-label={tr('Show users')} aria-expanded={open}
        onClick={() => { if (!open) input.current?.focus(); setOpen(!open) }}><ChevronDown size={18}/></button>
    </div>
    <div id={id + '-list'} role="listbox" aria-label={label} hidden={!open}
      className="max-h-56 overflow-y-auto rounded-xl border border-edge-default bg-navy-800 p-1">
      {!options.length && <p className="p-3 text-xs text-ink-muted">{tr('No matching users')}</p>}
      {options.map((person, i) => <button key={person.userId} type="button" role="option" tabIndex={-1}
        id={id + '-' + i} aria-selected={selected?.userId === person.userId}
        onMouseDown={e => e.preventDefault()} onClick={() => select(person)}
        className={`w-full flex items-center gap-3 text-left rounded-lg p-2 hover:bg-navy-700 ${index === i ? 'bg-blue-500/10' : ''}`}>
        <span className="size-8 shrink-0 rounded-full bg-blue-500/15 text-ink-link grid place-items-center text-xs font-semibold">{person.displayName.slice(0, 2).toUpperCase()}</span>
        <span className="min-w-0 flex-1"><span className="block text-sm font-medium truncate">{person.displayName}</span>
          <span className="block text-xs text-ink-muted truncate">{person.email}</span></span>
        {selected?.userId === person.userId && <Check size={16} className="text-ink-link"/>}
      </button>)}
    </div>
  </div>
}

export default function MemberPicker({ orgId, email, onChange, disabled }: {
  orgId: string; email: string; onChange: (email: string) => void; disabled?: boolean
}) {
  const [people, setPeople] = useState<Person[]>()
  const [failed, setFailed] = useState(false)
  const [attempt, retry] = useState(0)
  useEffect(() => {
    let active = true
    organizationsApi.memberCandidates(orgId)
      .then(rows => { if (active) setPeople(rows) })
      .catch(() => { if (active) setFailed(true) })
    return () => { active = false }
  }, [orgId, attempt])
  if (failed) return <button type="button" className="audit-button" onClick={() => {setFailed(false); retry(attempt + 1)}}>{tr('Failed to load users')} · {tr('Retry')}</button>
  if (!people) return <p role="status" className="text-sm text-ink-muted">{tr('Loading...')}</p>
  if (!people.length) return <p role="status" className="text-sm text-ink-secondary">{tr('No more users available to add.')}</p>
  return <PersonPicker people={people} selected={people.find(p => p.email === email)} label={tr('User')}
    choose={person => onChange(person?.email ?? '')} disabled={disabled}/>
}
