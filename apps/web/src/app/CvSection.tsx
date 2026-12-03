import { useRef, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { emptyCv } from '../../../../packages/shared/src/index'
import type { CvDetails } from '../../../../packages/shared/src/index'
import { Button } from '../components/Button'
import { useToast } from '../components/toastContext'
import { parseCvText, readCvFile } from '../lib/cv'
import type { CvResult } from '../lib/cv'
import { CV_KEY, removeCv, saveCv, useCv } from '../lib/profile'
import { Card } from './Card'

const field = 'w-full rounded-xl border border-line bg-white px-3 py-2.5 text-base outline-none focus:border-ink'
const label = 'mb-1 block text-sm font-semibold'

const NOTES: Record<string, string> = {
  limit: 'You have used today\'s smart scans, so we used the simple reader.',
  'ai-failed': 'The smart reader was busy, so we used the simple reader.',
  'ai-off': 'We used the simple reader.',
  offline: 'We could not reach the reader, so we used a simple one on your device.',
}

function List<T>({ title, items, onChange, blank, render, max }: { title: string; items: T[]; onChange: (v: T[]) => void; blank: T; render: (item: T, set: (v: T) => void) => React.ReactNode; max: number }) {
  return (
    <fieldset className="space-y-3">
      <legend className="text-sm font-bold uppercase tracking-wide text-muted">{title}</legend>
      {items.map((item, i) => (
        <div key={i} className="space-y-2 rounded-2xl bg-paper p-4">
          {render(item, (v) => onChange(items.map((x, j) => (j === i ? v : x))))}
          <button type="button" className="text-sm font-semibold text-accent" onClick={() => onChange(items.filter((_, j) => j !== i))}>Remove</button>
        </div>
      ))}
      {items.length < max && (
        <button type="button" className="text-sm font-semibold underline" onClick={() => onChange([...items, blank])}>Add {title.toLowerCase().replace(/s$/, '')}</button>
      )}
    </fieldset>
  )
}

function Review({ start, busy, onSave, onCancel }: { start: CvDetails; busy: boolean; onSave: (cv: CvDetails) => void; onCancel: () => void }) {
  const [cv, setCv] = useState<CvDetails>(start)
  const [skills, setSkills] = useState(start.skills.join(', '))
  const set = <K extends keyof CvDetails>(k: K, v: CvDetails[K]) => setCv((c) => ({ ...c, [k]: v }))
  const empty = !cv.headline && !cv.summary && !skills && !cv.experience.length && !cv.education.length

  return (
    <form
      className="space-y-6"
      onSubmit={(e) => { e.preventDefault(); onSave({ ...cv, skills: skills.split(',').map((s) => s.trim()).filter(Boolean).slice(0, 40) }) }}
    >
      <p className="text-sm text-muted">Check what we found. Fix anything that is wrong, then save. We do not keep your file, only what you save here.</p>
      <div><label className={label} htmlFor="cv-headline">Headline</label><input id="cv-headline" className={field} maxLength={160} value={cv.headline} onChange={(e) => set('headline', e.target.value)} /></div>
      <div><label className={label} htmlFor="cv-summary">Summary</label><textarea id="cv-summary" rows={4} className={field} maxLength={1500} value={cv.summary} onChange={(e) => set('summary', e.target.value)} /></div>
      <div><label className={label} htmlFor="cv-skills">Skills (separate with commas)</label><input id="cv-skills" className={field} value={skills} onChange={(e) => setSkills(e.target.value)} /></div>
      <List title="Experience" max={20} items={cv.experience} onChange={(v) => set('experience', v)} blank={{ title: '', company: '', period: '', summary: '' }}
        render={(x, s) => (<>
          <input aria-label="Job title" placeholder="Job title" className={field} maxLength={120} value={x.title} onChange={(e) => s({ ...x, title: e.target.value })} />
          <input aria-label="Company" placeholder="Company" className={field} maxLength={120} value={x.company} onChange={(e) => s({ ...x, company: e.target.value })} />
          <input aria-label="When" placeholder="When (for example 2022 - Present)" className={field} maxLength={60} value={x.period} onChange={(e) => s({ ...x, period: e.target.value })} />
          <textarea aria-label="What you did" placeholder="What you did" rows={2} className={field} maxLength={500} value={x.summary} onChange={(e) => s({ ...x, summary: e.target.value })} />
        </>)} />
      <List title="Education" max={10} items={cv.education} onChange={(v) => set('education', v)} blank={{ school: '', degree: '', period: '' }}
        render={(x, s) => (<>
          <input aria-label="School" placeholder="School" className={field} maxLength={140} value={x.school} onChange={(e) => s({ ...x, school: e.target.value })} />
          <input aria-label="Degree" placeholder="Degree or course" className={field} maxLength={140} value={x.degree} onChange={(e) => s({ ...x, degree: e.target.value })} />
          <input aria-label="When" placeholder="When" className={field} maxLength={60} value={x.period} onChange={(e) => s({ ...x, period: e.target.value })} />
        </>)} />
      <List title="Links" max={10} items={cv.links} onChange={(v) => set('links', v)} blank={{ label: '', url: '' }}
        render={(x, s) => (<>
          <input aria-label="Link name" placeholder="Name (GitHub, LinkedIn...)" className={field} maxLength={40} value={x.label} onChange={(e) => s({ ...x, label: e.target.value })} />
          <input aria-label="Link address" placeholder="Address" inputMode="url" className={field} maxLength={300} value={x.url} onChange={(e) => s({ ...x, url: e.target.value })} />
        </>)} />
      <div className="flex flex-wrap gap-3">
        <Button type="submit" disabled={busy || empty}>{busy ? 'Saving…' : 'Looks right, save it'}</Button>
        <Button type="button" variant="ghost" disabled={busy} onClick={onCancel}>Cancel</Button>
      </div>
    </form>
  )
}

export default function CvSection({ userId }: { userId: string }) {
  const queryClient = useQueryClient()
  const saved = useCv(userId)
  const fileRef = useRef<HTMLInputElement>(null)
  const [stage, setStage] = useState<'idle' | 'reading' | 'review'>('idle')
  const [result, setResult] = useState<CvResult | undefined>()
  const [pasting, setPasting] = useState(false)
  const [pasted, setPasted] = useState('')
  const toast = useToast()
  const [busy, setBusy] = useState(false)

  async function scan(getText: () => Promise<string>) {
    setStage('reading')
    const reading = toast.show({ tone: 'info', title: 'Reading your CV…', body: 'This happens on your device. We do not keep the file.', duration: 0 })
    try {
      const res = await parseCvText(await getText())
      setResult(res)
      if (res.note) toast.warn(NOTES[res.note], 'It finds less than the smart reader, so check each part.')
      else toast.success('We read your CV', 'Check the details, then save.')
      setStage('review')
      setPasted('')
      setPasting(false)
    } catch (e) {
      toast.error('We could not read that file', e instanceof Error ? e.message : undefined)
      setStage('idle')
    } finally {
      toast.dismiss(reading)
    }
    if (fileRef.current) fileRef.current.value = '' // the file is dropped as soon as its text is read
  }

  async function save(cv: CvDetails) {
    setBusy(true)
    const err = await saveCv(userId, cv)
    if (err) toast.error(err)
    else {
      toast.success('CV saved', 'It now counts toward your profile strength.')
      await queryClient.invalidateQueries({ queryKey: [...CV_KEY, userId] })
      setStage('idle')
      setResult(undefined)
    }
    setBusy(false)
  }

  async function clear() {
    setBusy(true)
    const err = await removeCv(userId)
    if (err) toast.error(err)
    else {
      await queryClient.invalidateQueries({ queryKey: [...CV_KEY, userId] })
      toast.info('CV details removed')
    }
    setBusy(false)
  }

  const cv = saved.data
  if (stage === 'review') {
    return <Card title="Check your CV details"><Review start={result?.cv ?? emptyCv()} busy={busy} onSave={(c) => void save(c)} onCancel={() => { setStage('idle'); setResult(undefined) }} /></Card>
  }

  return (
    <Card title="Your CV">
      {cv ? (
        <div className="space-y-3">
          <p className="text-xl font-extrabold leading-tight">{cv.headline || 'CV added'}</p>
          {cv.summary && <p className="text-muted">{cv.summary}</p>}
          <p className="text-sm text-muted">{cv.skills.length} skills · {cv.experience.length} jobs · {cv.education.length} schools</p>
        </div>
      ) : (
        <p className="text-lg leading-snug">Add your CV and we fill in your profile for you. We read it on your device, you check it, and we keep only the details you approve. The file itself is never saved.</p>
      )}
      <div className="mt-5 flex flex-wrap gap-3">
        <input ref={fileRef} type="file" accept=".pdf,.docx,.txt,.png,.jpg,.jpeg,.webp,application/pdf,image/*" className="sr-only" id="cv-file" aria-label="Choose your CV file"
          onChange={(e) => { const f = e.target.files?.[0]; if (f) void scan(() => readCvFile(f, (m) => toast.info(m))) }} />
        <Button type="button" disabled={stage === 'reading'} onClick={() => fileRef.current?.click()}>{stage === 'reading' ? 'Reading…' : cv ? 'Replace with a new CV' : 'Add your CV'}</Button>
        <Button type="button" variant="ghost" disabled={stage === 'reading'} onClick={() => setPasting((p) => !p)}>Paste text instead</Button>
        {cv && <Button type="button" variant="ghost" disabled={busy} onClick={() => void clear()}>Remove my CV details</Button>}
        {cv && <Button type="button" variant="ghost" onClick={() => { setResult({ cv, source: 'basic' }); setStage('review') }}>Edit</Button>}
      </div>
      {pasting && (
        <div className="mt-4 space-y-3">
          <label className={label} htmlFor="cv-paste">Paste your CV text</label>
          <textarea id="cv-paste" rows={8} className={field} value={pasted} maxLength={30000} onChange={(e) => setPasted(e.target.value)} />
          <Button type="button" disabled={pasted.trim().length < 40 || stage === 'reading'} onClick={() => void scan(async () => pasted.trim())}>Read this text</Button>
        </div>
      )}
      <p className="mt-4 text-xs text-muted">PDF, Word (.docx), a photo or scan of your CV, or text. Up to 5 MB.</p>
    </Card>
  )
}
