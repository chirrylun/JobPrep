import { trackName } from '../../../../packages/shared/src/index'
import { useEffect, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { EmailBlocksSchema } from '../../../../packages/shared/src/index'
import type { EmailBlock } from '../../../../packages/shared/src/index'
import { Button } from '../components/Button'
import { useToast } from '../components/toastContext'
import { AUDIENCES, MESSAGES_KEY, countAudience, deleteBroadcast, getBroadcast, saveBroadcast, sendBroadcast, sendTest } from '../lib/messages'
import type { Audience } from '../lib/messages'
import { Field } from './ui'
import { LEVELS, TRACKS, input } from './consts'
import { BlocksEditor, EmailPreview } from './EmailEditor'

const START: EmailBlock[] = [
  { type: 'heading', text: '' },
  { type: 'text', text: 'Hi {{first_name}},\n\n' },
  { type: 'button', label: '', url: '{{app_url}}/app' },
]

/** One campaign: who gets it, what it says, a test, and send. Newsletters are campaigns to the subscriber list. */
export default function Composer({ id, onClose }: { id: string | null; onClose: () => void }) {
  const qc = useQueryClient()
  const toast = useToast()
  const existing = useQuery({ queryKey: ['admin', 'broadcast', id], queryFn: () => getBroadcast(id!), enabled: Boolean(id) })

  const [bid, setBid] = useState<string | null>(id)
  const [name, setName] = useState('')
  const [audience, setAudience] = useState<Audience>('newsletter')
  const [track, setTrack] = useState('')
  const [level, setLevel] = useState('')
  const [subject, setSubject] = useState('')
  const [preheader, setPreheader] = useState('')
  const [blocks, setBlocks] = useState<EmailBlock[]>(START)
  const [ignoreCap, setIgnoreCap] = useState(false)
  const [busy, setBusy] = useState(false)
  const [locked, setLocked] = useState(false)

  useEffect(() => {
    const b = existing.data
    if (!b) return
    setName(b.name); setAudience(b.audience); setTrack(b.track ?? ''); setLevel(b.level ?? '')
    setSubject(b.subject); setPreheader(b.preheader); setIgnoreCap(b.ignore_cap)
    setBlocks(EmailBlocksSchema.catch([]).parse(b.blocks)); setLocked(b.status !== 'draft')
  }, [existing.data])

  const filters = audience === 'seekers'
  const count = useQuery({
    queryKey: ['admin', 'audience', audience, filters ? track : '', filters ? level : ''],
    queryFn: () => countAudience(audience, filters && track ? track : null, filters && level ? level : null),
  })
  const will = count.data ? (ignoreCap ? count.data.total : count.data.total - count.data.capped) : null
  const picked = AUDIENCES.find((a) => a.value === audience)

  async function save(): Promise<string | null> {
    try {
      const saved = await saveBroadcast({ id: bid ?? undefined, name, audience, track: filters ? track : null, level: filters ? level : null, subject, preheader, blocks, ignore_cap: ignoreCap })
      setBid(saved)
      void qc.invalidateQueries({ queryKey: MESSAGES_KEY })
      return saved
    } catch (e) {
      toast.error('Could not save', e instanceof Error ? e.message : undefined)
      return null
    }
  }

  async function run(fn: () => Promise<void>) {
    setBusy(true)
    try { await fn() } finally { setBusy(false) }
  }

  const saveDraft = () => run(async () => { if (await save()) toast.success('Saved') })
  const test = () => run(async () => {
    try {
      await sendTest(subject, preheader, blocks)
      toast.success('Test queued', 'It goes to your admin email within a minute.')
    } catch (e) { toast.error('Could not send a test', e instanceof Error ? e.message : undefined) }
  })
  const send = () => run(async () => {
    if (!subject.trim() || !blocks.length) { toast.error('Add a subject and some content first'); return }
    if (!window.confirm(`Send "${subject}" to ${will ?? 'these'} people now? This cannot be undone.`)) return
    const saved = await save()
    if (!saved) return
    try {
      const r = await sendBroadcast(saved)
      toast.success(`Sending to ${r.queued} people`, r.skipped ? `${r.skipped} skipped because they got an email recently.` : undefined)
      onClose()
    } catch (e) { toast.error('Could not send', e instanceof Error ? e.message : undefined) }
  })
  const remove = () => run(async () => {
    if (!bid || !window.confirm('Delete this draft?')) return
    try { await deleteBroadcast(bid); void qc.invalidateQueries({ queryKey: MESSAGES_KEY }); onClose() }
    catch (e) { toast.error('Could not delete', e instanceof Error ? e.message : undefined) }
  })

  return (
    <div>
      <button type="button" onClick={onClose} className="text-sm font-semibold text-muted hover:text-ink">← All campaigns</button>
      <h2 className="mt-3 text-3xl">{locked ? 'Campaign' : bid ? 'Edit campaign' : 'New campaign'}</h2>
      {locked && <p className="mt-2 rounded-2xl bg-chip px-4 py-3 text-sm">This one has been sent, so it is read only.</p>}

      <div className="mt-8 grid gap-8 lg:grid-cols-[1fr_1fr]">
        <fieldset disabled={locked || busy} className="min-w-0 space-y-6">
          <Field label="Name" hint="Only you see this">
            <input className={input} value={name} maxLength={120} onChange={(e) => setName(e.target.value)} placeholder="December newsletter" />
          </Field>

          <div>
            <Field label="Who gets it">
              <select className={input} value={audience} onChange={(e) => setAudience(e.target.value as Audience)}>
                {AUDIENCES.map((a) => <option key={a.value} value={a.value}>{a.label}</option>)}
              </select>
            </Field>
            <p className="mt-1.5 text-sm text-muted">{picked?.hint}</p>
            {filters && (
              <div className="mt-3 grid grid-cols-2 gap-3">
                <select className={input} value={track} onChange={(e) => setTrack(e.target.value)} aria-label="Kind of work">
                  <option value="">Any kind of work</option>
                  {TRACKS.map((t) => <option key={t} value={t}>{trackName(t)}</option>)}
                </select>
                <select className={input} value={level} onChange={(e) => setLevel(e.target.value)} aria-label="Level">
                  <option value="">Any level</option>
                  {LEVELS.map((l) => <option key={l} value={l}>{l}</option>)}
                </select>
              </div>
            )}
            <p className="mt-3 rounded-2xl bg-chip px-4 py-3 text-sm" role="status">
              {count.isLoading || !count.data ? 'Counting…' : (
                <>
                  <strong>{will}</strong> will get it.
                  {!ignoreCap && count.data.capped > 0 && ` ${count.data.capped} are skipped because they got an email in the last ${count.data.cap_days} days.`}
                  {count.data.total === 0 && ' Nobody matches yet.'}
                </>
              )}
            </p>
            <label className="mt-3 flex items-start gap-2.5 text-sm">
              <input type="checkbox" className="mt-0.5 h-4 w-4 accent-ink" checked={ignoreCap} onChange={(e) => setIgnoreCap(e.target.checked)} />
              <span>Send even to people who got an email recently. <span className="text-muted">Only for something that cannot wait.</span></span>
            </label>
          </div>

          <Field label="Subject">
            <input className={input} value={subject} maxLength={150} onChange={(e) => setSubject(e.target.value)} placeholder="What is in it, in a few words" />
          </Field>
          <Field label="Preview text" hint="The grey line next to the subject in most inboxes">
            <input className={input} value={preheader} maxLength={200} onChange={(e) => setPreheader(e.target.value)} />
          </Field>

          <div>
            <p className="mb-2 text-sm font-semibold">Content</p>
            <BlocksEditor blocks={blocks} onChange={setBlocks} />
          </div>
        </fieldset>

        <div className="min-w-0 lg:sticky lg:top-40 lg:self-start">
          <p className="mb-2 text-sm font-semibold">Preview</p>
          <EmailPreview subject={subject} preheader={preheader} blocks={blocks} />
          {!locked && (
            <div className="mt-5 flex flex-wrap gap-3">
              <Button onClick={() => void send()} disabled={busy || count.isLoading || will === 0}>Send{will ? ` to ${will}` : ''}</Button>
              <Button variant="ghost" onClick={() => void test()} disabled={busy}>Send me a test</Button>
              <Button variant="ghost" onClick={() => void saveDraft()} disabled={busy}>Save draft</Button>
              {bid && <button type="button" onClick={() => void remove()} className="px-2 text-sm font-semibold text-accent">Delete</button>}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
