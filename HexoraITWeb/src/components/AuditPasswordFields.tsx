import { useEffect, useRef, useState } from 'react'
import { Eye, EyeOff } from 'lucide-react'
import { tr, useLocale } from '../i18n'

const field = 'w-full rounded-lg border border-edge-default bg-navy-900 px-3 py-2 text-sm text-ink-primary'

export default function AuditPasswordFields({ setup, disabled }: { setup: boolean; disabled?: boolean }) {
  useLocale()
  const [shown, setShown] = useState(false)
  const [strength, setStrength] = useState(0)
  const passwordInput = useRef<HTMLInputElement>(null)

  useEffect(() => {
    const form = passwordInput.current?.form
    const reset = () => { setStrength(0); setShown(false) }
    form?.addEventListener('reset', reset)
    return () => form?.removeEventListener('reset', reset)
  }, [])
  return <div className="space-y-3">
    <label className="block space-y-1 text-sm text-ink-muted">
      <span>{tr('Audit password')}</span>
      <input ref={passwordInput} className={field} name="auditPassword" type={shown ? 'text' : 'password'} required minLength={16} maxLength={1024}
        autoComplete={setup ? 'new-password' : 'current-password'} disabled={disabled}
        title={tr(setup ? 'Use a unique passphrase of at least 16 characters.' : 'Enter the audit password you set when creating or securing this repository.')}
        onChange={event => {
          if (!setup) return
          const value = event.target.value
          const variety = new Set(value).size
          setStrength(value.length === 0 ? 0 : value.length < 16 || variety < 5 ? 1 :
            value.length < 24 || variety < 9 ? 2 : value.length < 32 || variety < 12 ? 3 : 4)
        }} />
    </label>
    {setup && <>
      <label className="block space-y-1 text-sm text-ink-muted">
        <span>{tr('Confirm audit password')}</span>
        <input className={field} name="passwordConfirmation" type={shown ? 'text' : 'password'} required minLength={16}
          maxLength={1024} autoComplete="new-password" disabled={disabled} />
      </label>
      <meter className="w-full" min={0} low={2} high={3} optimum={4} max={4} value={strength}
        aria-label={tr('Estimated password strength')} />
      <p className="text-xs text-ink-muted">{tr('Use a unique passphrase of at least 16 characters.')}</p>
      <label className="flex items-start gap-2 text-sm text-ink-primary">
        <input type="checkbox" name="understandsPasswordLoss" required disabled={disabled} className="mt-1" />
        <span>{tr('I understand that losing the audit password makes its files unrecoverable.')}</span>
      </label>
    </>}
    <button type="button" className="inline-flex items-center gap-2 text-sm text-blue-400" disabled={disabled} aria-pressed={shown}
      onClick={() => setShown(previous => !previous)}>
      {shown ? <EyeOff size={16} aria-hidden="true" /> : <Eye size={16} aria-hidden="true" />}
      {tr(shown ? 'Hide password' : 'Show password')}
    </button>
  </div>
}
