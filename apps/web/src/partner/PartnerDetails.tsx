import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { Button } from '../components/Button'
import { useToast } from '../components/toastContext'
import { Field } from '../admin/ui'
import { input } from '../admin/consts'
import { KIND_LABEL, PARTNER_KEY, VOLUME_LABEL, asWebAddress, originOf, updatePartner, useThisPartner } from '../lib/partner'

export default function PartnerDetails() {
  const p = useThisPartner()
  const qc = useQueryClient()
  const toast = useToast()
  const [name, setName] = useState(p.name)
  const [website, setWebsite] = useState(p.website)
  const [contact, setContact] = useState(p.contact_name)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function save(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true); setError('')
    try {
      await updatePartner({ name: name.trim(), website: asWebAddress(website), contact: contact.trim(), origins: [...new Set([...p.return_origins, originOf(website)].filter(Boolean))], webhook: p.webhook_url })
      await qc.invalidateQueries({ queryKey: PARTNER_KEY })
      toast.success('Saved')
    } catch (err) { setError(err instanceof Error ? err.message : 'That did not save.') }
    finally { setBusy(false) }
  }

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-4xl sm:text-5xl">Details</h1>
        <p className="mt-3 text-lg text-muted">How your company appears to us.</p>
      </header>
      <form onSubmit={save} className="max-w-xl space-y-5 rounded-3xl border border-line bg-white p-6">
        <Field label="Company name"><input className={input} value={name} onChange={(e) => setName(e.target.value)} maxLength={80} /></Field>
        <Field label="Website"><input className={input} value={website} onChange={(e) => setWebsite(e.target.value)} maxLength={200} inputMode="url" aria-invalid={!originOf(website)} /></Field>
        {!originOf(website) && <p role="alert" className="-mt-3 text-sm font-semibold text-accent">Add your website, starting with https://</p>}
        <Field label="Your name"><input className={input} value={contact} onChange={(e) => setContact(e.target.value)} maxLength={80} /></Field>
        <dl className="grid gap-3 rounded-2xl bg-chip p-4 text-sm sm:grid-cols-2">
          <div><dt className="text-muted">Signed in as</dt><dd className="font-semibold">{p.email ?? '—'}</dd></div>
          <div><dt className="text-muted">Partner code</dt><dd className="font-mono font-semibold">{p.slug}</dd></div>
          <div><dt className="text-muted">Type</dt><dd className="font-semibold">{KIND_LABEL[p.kind]}</dd></div>
          <div><dt className="text-muted">Size</dt><dd className="font-semibold">{VOLUME_LABEL[p.volume]}</dd></div>
        </dl>
        {error && <p role="alert" className="text-sm font-semibold text-accent">{error}</p>}
        <Button type="submit" disabled={busy || name.trim().length < 2 || !originOf(website)}>{busy ? 'Saving...' : 'Save'}</Button>
      </form>
    </div>
  )
}
