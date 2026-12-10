import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query'
import Logo from '../components/Logo'
import { Button } from '../components/Button'
import { Choice, Field } from '../admin/ui'
import { input } from '../admin/consts'
import { PARTNER_KEY, KIND_LABEL, VOLUME_LABEL, applyAsPartner, asWebAddress, parseOrigins } from '../lib/partner'
import type { PartnerKind, PartnerVolume } from '../lib/partner'

const STEPS = ['Your company', 'What you run', 'Connect'] as const

/** Three short steps, one thing at a time. Sending it creates the application and opens the dashboard. */
export default function PartnerOnboarding() {
  const qc = useQueryClient()
  const navigate = useNavigate()
  const [step, setStep] = useState(0)
  const [name, setName] = useState('')
  const [website, setWebsite] = useState('')
  const [contact, setContact] = useState('')
  const [kind, setKind] = useState<PartnerKind | ''>('')
  const [volume, setVolume] = useState<PartnerVolume | ''>('')
  const [origins, setOrigins] = useState('')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const ready = [name.trim().length >= 2, Boolean(kind && volume), true][step]

  async function submit() {
    const parsed = parseOrigins(origins)
    if (parsed.error) { setError(parsed.error); return }
    setBusy(true); setError('')
    try {
      await applyAsPartner({
        name: name.trim(), website: asWebAddress(website), contact: contact.trim(),
        kind: kind as PartnerKind, volume: volume as PartnerVolume, origins: parsed.origins, note: note.trim(),
      })
      await qc.invalidateQueries({ queryKey: PARTNER_KEY })
      navigate('/partner/integration', { replace: true })
    } catch (e) {
      setError(e instanceof Error ? e.message : 'We could not create your account. Try again.')
      setBusy(false)
    }
  }

  function next() {
    setError('')
    if (step < STEPS.length - 1) setStep(step + 1)
    else void submit()
  }

  return (
    <main className="mx-auto flex min-h-screen max-w-xl flex-col px-5 py-8 sm:py-12">
      <Logo />
      <div className="mt-10" aria-label={`Step ${step + 1} of ${STEPS.length}: ${STEPS[step]}`}>
        <div className="flex gap-1.5">
          {STEPS.map((s, i) => <span key={s} className={`h-1.5 flex-1 rounded-full ${i <= step ? 'bg-ink' : 'bg-chip-active'}`} />)}
        </div>
        <p className="mt-3 text-sm font-semibold text-muted">Step {step + 1} of {STEPS.length}</p>
      </div>

      <form onSubmit={(e) => { e.preventDefault(); if (ready && !busy) next() }} className="mt-6 flex-1">
        {step === 0 && (
          <div className="space-y-5">
            <h1 className="text-4xl">Tell us about your company</h1>
            <Field label="Company name"><input className={input} value={name} onChange={(e) => setName(e.target.value)} maxLength={80} autoFocus autoComplete="organization" placeholder="Acme Jobs" /></Field>
            <Field label="Website" hint="Optional"><input className={input} value={website} onChange={(e) => setWebsite(e.target.value)} maxLength={200} inputMode="url" autoComplete="url" placeholder="www.acmejobs.com" /></Field>
            <Field label="Your name" hint="Optional"><input className={input} value={contact} onChange={(e) => setContact(e.target.value)} maxLength={80} autoComplete="name" /></Field>
          </div>
        )}

        {step === 1 && (
          <div className="space-y-6">
            <h1 className="text-4xl">What do you run?</h1>
            <div className="space-y-2.5" role="group" aria-label="What best describes you">
              {(Object.keys(KIND_LABEL) as PartnerKind[]).map((k) => <Choice key={k} selected={kind === k} onClick={() => setKind(k)} title={KIND_LABEL[k]} />)}
            </div>
            <div>
              <h2 className="mb-3 text-xl font-extrabold">How many jobs are posted?</h2>
              <div className="space-y-2.5" role="group" aria-label="Jobs posted">
                {(Object.keys(VOLUME_LABEL) as PartnerVolume[]).map((v) => <Choice key={v} selected={volume === v} onClick={() => setVolume(v)} title={VOLUME_LABEL[v]} />)}
              </div>
            </div>
          </div>
        )}

        {step === 2 && (
          <div className="space-y-5">
            <h1 className="text-4xl">How will you connect?</h1>
            <Field label="Return addresses" hint="Optional, you can add these later">
              <textarea className={`${input} min-h-24`} value={origins} onChange={(e) => setOrigins(e.target.value)} placeholder={'https://www.acmejobs.com'} />
            </Field>
            <p className="-mt-2 text-sm text-muted">After a candidate takes a test we send them back to one of these websites. One address per line, up to 5.</p>
            <Field label="Anything we should know?" hint="Optional">
              <textarea className={`${input} min-h-24`} value={note} onChange={(e) => setNote(e.target.value)} maxLength={1000} placeholder="For example, how recruiters post jobs on your site." />
            </Field>
          </div>
        )}

        {error && <p role="alert" className="mt-5 text-sm font-semibold text-accent">{error}</p>}

        <div className="mt-8 flex items-center gap-3">
          {step > 0 && <Button type="button" variant="ghost" disabled={busy} onClick={() => { setError(''); setStep(step - 1) }}>Back</Button>}
          <Button type="submit" disabled={!ready || busy}>{step < STEPS.length - 1 ? 'Continue' : busy ? 'Creating...' : 'Create my account'}</Button>
        </div>
      </form>
    </main>
  )
}
