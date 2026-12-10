import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { Button } from '../components/Button'
import { useToast } from '../components/toastContext'
import { Field } from '../admin/ui'
import { input } from '../admin/consts'
import { PARTNER_KEY, parseOrigins, revealSecret, rollSecret, updatePartner, useThisPartner } from '../lib/partner'

const card = 'rounded-3xl border border-line bg-white p-6'

async function copy(text: string, say: (m: string) => void) {
  try { await navigator.clipboard.writeText(text); say('Copied') } catch { say('Could not copy. Select it and copy by hand.') }
}

function PartnerCode({ slug }: { slug: string }) {
  const toast = useToast()
  const link = `https://jobsprep.online/?ref=${slug}`
  return (
    <section className={card}>
      <h2 className="text-xl font-extrabold">Partner code</h2>
      <p className="mt-1 text-muted">Public. It tells us which launch links and tests came from you.</p>
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <code className="rounded-xl bg-chip px-4 py-2.5 font-mono text-[15px]">{slug}</code>
        <Button variant="ghost" onClick={() => void copy(slug, (m) => toast.info(m))}>Copy</Button>
      </div>
      <p className="mt-5 font-semibold">Your link</p>
      <p className="mt-1 text-muted">Add your code to any JobsPrep link. Recruiters who sign up from it are counted on your dashboard, along with their tests and candidates.</p>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <code className="min-w-0 break-all rounded-xl bg-chip px-4 py-2.5 font-mono text-[15px]">{link}</code>
        <Button variant="ghost" onClick={() => void copy(link, (m) => toast.info(m))}>Copy</Button>
      </div>
    </section>
  )
}

function SecretKey() {
  const toast = useToast()
  const [secret, setSecret] = useState<string | null>(null)
  const [shown, setShown] = useState(false)
  const [busy, setBusy] = useState(false)

  async function show() {
    if (shown) { setShown(false); return }
    setBusy(true)
    try {
      const s = secret ?? (await revealSecret())
      if (!s) toast.error('No key yet', 'Your key appears once you are approved.')
      else { setSecret(s); setShown(true) }
    } catch (e) { toast.error('Could not load your key', e instanceof Error ? e.message : undefined) }
    finally { setBusy(false) }
  }

  async function roll() {
    if (!window.confirm('Make a new secret key?\n\nThe current key stops working straight away. Anything using it, such as your server, needs the new one.')) return
    setBusy(true)
    try { const s = await rollSecret(); setSecret(s); setShown(true); toast.success('New key made') }
    catch (e) { toast.error('Could not make a new key', e instanceof Error ? e.message : undefined) }
    finally { setBusy(false) }
  }

  return (
    <section className={card}>
      <h2 className="text-xl font-extrabold">Secret key</h2>
      <p className="mt-1 text-muted">Private. Keep it on your server and never put it in a web page or an app. We use it to check that launch links and results are really yours.</p>
      <div className="mt-4 break-all rounded-xl bg-chip px-4 py-3 font-mono text-[14px] leading-relaxed" aria-live="polite">
        {shown && secret ? secret : 'jps_live_••••••••••••••••••••••••••••••••'}
      </div>
      <div className="mt-4 flex flex-wrap gap-3">
        <Button variant="ghost" disabled={busy} onClick={() => void show()}>{shown ? 'Hide' : 'Show key'}</Button>
        {shown && secret && <Button variant="ghost" onClick={() => void copy(secret, (m) => toast.info(m))}>Copy</Button>}
        <Button variant="ghost" disabled={busy} onClick={() => void roll()}>Make a new key</Button>
      </div>
    </section>
  )
}

function Addresses({ origins, webhook, name, website, contact }: { origins: string[]; webhook: string; name: string; website: string; contact: string }) {
  const qc = useQueryClient()
  const toast = useToast()
  const [o, setO] = useState(origins.join('\n'))
  const [w, setW] = useState(webhook)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function save(e: React.FormEvent) {
    e.preventDefault()
    const parsed = parseOrigins(o)
    if (parsed.error) { setError(parsed.error); return }
    setBusy(true); setError('')
    try {
      await updatePartner({ name, website, contact, origins: parsed.origins, webhook: w.trim() })
      await qc.invalidateQueries({ queryKey: PARTNER_KEY })
      setO(parsed.origins.join('\n'))
      toast.success('Saved')
    } catch (err) { setError(err instanceof Error ? err.message : 'That did not save.') }
    finally { setBusy(false) }
  }

  return (
    <form onSubmit={save} className={`${card} space-y-5`}>
      <div>
        <h2 className="text-xl font-extrabold">Your websites</h2>
        <p className="mt-1 text-muted">After a candidate takes a test, we send them back to your site. For safety we only ever send people to the websites listed here. We added yours when you signed up.</p>
      </div>
      <Field label="Websites we can send people back to" hint="One per line">
        <textarea className={`${input} min-h-24`} value={o} onChange={(e) => setO(e.target.value)} placeholder="https://www.example.com" />
      </Field>
      <Field label="Result notifications" hint="Optional. A web address on your server where we post each finished test, so your records update even if the candidate closes the page.">
        <input className={input} value={w} onChange={(e) => setW(e.target.value)} inputMode="url" maxLength={300} placeholder="https://www.example.com/hooks/jobsprep" />
      </Field>
      {error && <p role="alert" className="text-sm font-semibold text-accent">{error}</p>}
      <Button type="submit" disabled={busy}>{busy ? 'Saving...' : 'Save'}</Button>
    </form>
  )
}

const SIGN = `const crypto = require('crypto')
const sign = (secret, fields) => crypto.createHmac('sha256', secret).update(fields.join('\\n')).digest('hex')
const ts = Math.floor(Date.now() / 1000)

// 1. Recruiter setup popup (open this in a popup window)
const launchSig = sign(SECRET, ['launch', CODE, jobId, jobTitle, category, recruiterEmail, jobFormUrl, ts])
const launchUrl = 'https://jobsprep.online/connect/' + CODE + '?' + new URLSearchParams({
  job: jobId, title: jobTitle, category, email: recruiterEmail, return: jobFormUrl, ts, sig: launchSig })

// 2. Applicant link (build it for each signed-in applicant, using the test link you got back)
const applySig = sign(SECRET, ['apply', CODE, jobId, applicantId, jobPageUrl, ts])
const testUrl = baseTestUrl + '?' + new URLSearchParams({
  pp: CODE, pj: jobId, pa: applicantId, pr: jobPageUrl, pts: ts, psig: applySig })`

const VERIFY = `// 3. When the applicant lands back on jobPageUrl?jobsprep_result=TOKEN
const [body, sig] = token.split('.')
const ok = sig === crypto.createHmac('sha256', SECRET).update(body).digest('hex')
const r = JSON.parse(Buffer.from(body, 'base64url').toString())
// Trust it only if ok && r.exp > now && r.job === jobId && r.applicant === applicantId.
// r.passed is true, false, or null while written answers are still being read.
// Show the real Apply link only when r.passed === true.

// 4. Webhook (optional): we POST the same JSON to your webhook address.
// Header: JobsPrep-Signature: t=<seconds>,v1=<hmac of t + "." + raw body>
const [t, v1] = header.split(',').map((x) => x.split('=')[1])
const good = v1 === crypto.createHmac('sha256', SECRET).update(t + '.' + rawBody).digest('hex')`

function DeveloperGuide({ slug }: { slug: string }) {
  const toast = useToast()
  const code = (text: string) => (
    <div className="relative">
      <pre className="overflow-x-auto rounded-2xl bg-ink p-4 text-[13px] leading-relaxed text-paper"><code>{text}</code></pre>
      <button type="button" onClick={() => void copy(text, (m) => toast.info(m))} className="absolute right-3 top-3 rounded-full bg-paper/15 px-3 py-1 text-xs font-semibold text-paper hover:bg-paper/25">Copy</button>
    </div>
  )
  return (
    <section className={card}>
      <h2 className="text-xl font-extrabold">Developer guide</h2>
      <p className="mt-1 max-w-2xl text-muted">
        Everything is signed with your secret key on your server, never in the browser. Your partner code is <code className="rounded bg-chip px-1.5 py-0.5">{slug}</code>. Links must be signed within 2 hours of being used.
      </p>
      <div className="mt-5 space-y-4">
        {code(SIGN)}
        {code(VERIFY)}
      </div>
      <ul className="mt-5 list-disc space-y-1.5 pl-5 text-muted">
        <li>The popup tells your page when the test is ready: <code className="rounded bg-chip px-1.5 py-0.5">window.addEventListener('message', e =&gt; e.data.type === 'jobsprep:test' &amp;&amp; e.data.url)</code>. Check that the message comes from jobsprep.online. If the popup could not report back, the recruiter returns to your job form with <code className="rounded bg-chip px-1.5 py-0.5">?jobsprep_test=URL</code>.</li>
        <li>Return addresses must be on one of your allowed websites (above). Anything else is refused.</li>
        <li>Failed webhooks are tried again over several hours, so make your endpoint safe to call twice.</li>
      </ul>
    </section>
  )
}

export default function PartnerIntegration() {
  const p = useThisPartner()
  const active = p.status === 'active'
  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-4xl sm:text-5xl">Integration</h1>
        <p className="mt-3 max-w-2xl text-lg text-muted">Everything you need to connect your platform. Recruiters set up tests in a popup on JobsPrep, and candidates come back to your site with a signed result.</p>
      </header>

      {active ? (
        <>
          <PartnerCode slug={p.slug} />
          <SecretKey />
        </>
      ) : (
        <section className={`${card} bg-chip`}>
          <h2 className="text-xl font-extrabold">Your key is switched off</h2>
          <p className="mt-1 max-w-xl text-muted">
            Your key is switched off while your account is paused. Write to us in your inbox to get it back.
          </p>
        </section>
      )}

      <Addresses key={`${p.return_origins.join()}|${p.webhook_url}`} origins={p.return_origins} webhook={p.webhook_url} name={p.name} website={p.website} contact={p.contact_name} />

      <section className={card}>
        <h2 className="text-xl font-extrabold">How it fits together</h2>
        <ol className="mt-3 list-decimal space-y-2 pl-5 text-muted">
          <li>Your site opens a signed JobsPrep link in a popup when a recruiter turns on a test.</li>
          <li>The recruiter picks a template or writes questions, then the link goes back to their job post.</li>
          <li>A candidate passes the test and returns to your site with a signed result. Your server checks it with your secret key.</li>
        </ol>
      </section>

      <DeveloperGuide slug={p.slug} />
    </div>
  )
}
