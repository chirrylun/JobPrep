import { useState } from 'react'
import Stars from '../components/Stars'
import { Navigate, useNavigate } from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query'
import { Button } from '../components/Button'
import { useAccount } from '../lib/useAccount'
import { afterTestMade, inJobFlow } from '../lib/jobs'
import { LAUNCHED_KEY, TestError, createRecruiterTest, createTestFromPack, setTestAiTraining, setTestRetakes, useBankCount, useBankSummary, useSamples } from '../lib/tests'
import type { BuilderSlot, CustomQuestion } from '../lib/tests'
import CustomQuestions from './CustomQuestions'
import RoleTestPicker from './RoleTestPicker'
import type { PackChoice } from './RoleTestPicker'
import LimitNotice from './LimitNotice'
import Wizard from '../admin/Wizard'
import type { WizardStep } from '../admin/Wizard'
import { Choice } from '../admin/ui'
import { Rich } from '../components/Rich'

type Level = 'entry' | 'junior' | 'mid' | 'senior' | 'lead'

type TrackChoice = 'frontend' | 'backend' | 'data-analyst' | 'other'
const OTHER_MIN = 2
const OTHER_MAX = 60
const TRACKS: { value: TrackChoice; label: string; hint: string; test: string }[] = [
  { value: 'frontend', label: 'Frontend developer', hint: 'Builds the parts of an app people see and tap', test: 'frontend developer test' },
  { value: 'backend', label: 'Backend developer', hint: 'Builds the servers, data and APIs behind the scenes', test: 'backend developer test' },
  { value: 'data-analyst', label: 'Data analyst', hint: 'Finds answers in data with SQL, spreadsheets and charts', test: 'data analyst test' },
  { value: 'other', label: 'Another role', hint: 'Designer, QA, product manager, sales... Type the role and write your own questions.', test: 'test' },
]
const LEVELS: { value: Level; label: string; hint: string }[] = [
  { value: 'entry', label: 'Entry', hint: 'Looking for a first job' },
  { value: 'junior', label: 'Junior', hint: 'Up to about 2 years of work' },
  { value: 'mid', label: 'Mid-level', hint: 'About 2 to 5 years of work' },
  { value: 'senior', label: 'Senior', hint: '5 or more years of work' },
  { value: 'lead', label: 'Lead', hint: 'Guides other people too' },
]
const MIX: { value: number; label: string; hint: string }[] = [
  { value: 0, label: 'A balanced mix', hint: 'Easy, medium and hard questions together. Best for most roles.' },
  { value: 1, label: 'Mostly easy', hint: 'Good for screening lots of people quickly' },
  { value: 2, label: 'Mostly medium', hint: 'A fair test of the level' },
  { value: 3, label: 'Mostly hard', hint: 'To find the strongest people' },
]
const SOURCES: { value: 'ours' | 'mine' | 'both'; label: string; hint: string }[] = [
  { value: 'ours', label: 'Ours', hint: 'Real-life questions written by our team. Nothing to write.' },
  { value: 'mine', label: 'Yours', hint: 'Write your own questions and answers for what matters in your team.' },
  { value: 'both', label: 'A mix of both', hint: 'Start with ours, then add your own on top.' },
]
const COUNTS = [5, 10, 15, 20]
const TIMES = [0, 15, 20, 30, 45, 60]
const MARKS = [50, 60, 70, 80]
const RETAKES = [0, 1, 2, 3]
const MIN_TIME = 5
const MAX_TIME = 240

const labelOf = <T,>(list: { value: T; label: string }[], v: T | null) => list.find((x) => x.value === v)?.label ?? ''
const first = (v: unknown) => (Array.isArray(v) ? v[0] : v) as string | undefined

function Round({ on, children, onClick, disabled }: { on: boolean; children: React.ReactNode; onClick: () => void; disabled?: boolean }) {
  return (
    <button type="button" aria-pressed={on} disabled={disabled} onClick={onClick}
      className={`rounded-full border px-5 py-2.5 font-semibold transition disabled:cursor-not-allowed disabled:opacity-30 ${on ? 'border-ink bg-ink text-paper' : 'border-line bg-white hover:border-ink'}`}>
      {children}
    </button>
  )
}

/** Recruiters: build a test of your own, one question at a time, with a live preview. */
export default function BuildTest() {
  const account = useAccount()
  const navigate = useNavigate()
  const qc = useQueryClient()
  const answers = account?.roles.recruiter?.answers ?? {}
  const suggestedLevel = (LEVELS.map((l) => l.value) as string[]).includes(first(answers.hireLevel) ?? '') ? (first(answers.hireLevel) as Level) : null

  const [i, setI] = useState(0)
  const [start, setStart] = useState<'build' | 'pick' | 'role' | null>(null)
  const [track, setTrack] = useState<TrackChoice | null>(null)
  const [otherRole, setOtherRole] = useState('')
  const [pack, setPack] = useState<PackChoice | null>(null)
  const [level, setLevel] = useState<Level | null>(suggestedLevel)
  const [source, setSource] = useState<'ours' | 'mine' | 'both' | null>(null)
  const [aiOk, setAiOk] = useState(false)
  const [custom, setCustom] = useState<CustomQuestion[]>([])
  const [editingOwn, setEditingOwn] = useState(false)
  const [listed, setListed] = useState(false)
  const [shareChosen, setShareChosen] = useState(false)
  const [count, setCount] = useState<number | null>(10)
  const [mix, setMix] = useState(0)
  const [topics, setTopics] = useState<string[]>([])
  const [duration, setDuration] = useState<number | null>(30)
  const [passMark, setPassMark] = useState(60)
  const [timeText, setTimeText] = useState('')
  const [retakes, setRetakes] = useState(0)
  const [retakeText, setRetakeText] = useState('')
  const [title, setTitle] = useState('')
  const [titleTouched, setTitleTouched] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const isOther = track === 'other'
  const roleText = otherRole.replace(/\s+/g, ' ').trim()
  const roleOk = !isOther || (roleText.length >= OTHER_MIN && roleText.length <= OTHER_MAX && !['frontend', 'backend', 'data-analyst', 'other'].includes(roleText.toLowerCase()))
  const roleName = isOther ? roleText : labelOf(TRACKS, track)
  const bankTrack = isOther ? null : track
  const summary = useBankSummary(bankTrack, level)
  const samples = useSamples(bankTrack, level)
  const available = useBankCount(bankTrack, level, topics)
  const have = available.data ?? 20

  if (account && account.active !== 'recruiter') return <Navigate to="/app/tests" replace />

  const autoTitle = [labelOf(LEVELS, level), isOther ? (roleText ? `${roleText} test` : 'test') : track ? (TRACKS.find((t) => t.value === track)?.test ?? `${track} test`) : 'test'].filter(Boolean).join(' ')
  const shownTitle = titleTouched ? title : autoTitle
  const timeOk = timeText === '' || (Number(timeText) >= MIN_TIME && Number(timeText) <= MAX_TIME)
  const retakeOk = true
  const src = isOther ? 'mine' : source
  const useOurs = src !== 'mine'
  const useMine = src === 'mine' || src === 'both'
  const tooMany = useOurs && count !== null && count > have

  async function createFromPack() {
    if (!pack) return
    setBusy(true); setError('')
    try {
      const r = await createTestFromPack(pack.slug, pack.vars)
      await qc.invalidateQueries({ queryKey: LAUNCHED_KEY })
      navigate(inJobFlow() ? afterTestMade(r.id) : `/app/tests/${r.id}`, { state: { created: true } })
    } catch (e) {
      setError(e instanceof TestError && (e.message === 'FREE_LIMIT' || e.message === 'PRO_LIMIT') ? 'You have used all the tests your plan allows. Upgrade to add more.' : e instanceof TestError ? e.message : 'Could not create the test.')
      setBusy(false)
    }
  }

  async function create() {
    if (!track || !roleOk || !level || (useOurs && !count) || (useMine && custom.length === 0)) return
    setBusy(true); setError('')
    const slots: BuilderSlot[] = useOurs && count ? [{ count, ...(mix ? { difficulty: mix } : {}), ...(topics.length ? { topics } : {}) }] : []
    try {
      const r = await createRecruiterTest({ title: shownTitle.trim() || autoTitle, track: isOther ? 'other' : track, ...(isOther ? { otherRole: roleText } : {}), level, duration, passMark, slots, custom: useMine ? custom : [], listed })
      if (retakes > 0) await setTestRetakes(r.id, retakes).catch(() => undefined)
      if (useMine && aiOk) await setTestAiTraining(r.id, true).catch(() => undefined)
      await qc.invalidateQueries({ queryKey: LAUNCHED_KEY })
      navigate(inJobFlow() ? afterTestMade(r.id) : `/app/tests/${r.id}`, { state: { created: true } })
    } catch (e) {
      setError(e instanceof TestError ? e.message : 'Could not create the test.')
      setBusy(false)
    }
  }

  const steps: WizardStep[] = ([
    {
      key: 'start',
      title: 'How do you want to start?',
      help: 'You get a link to send to candidates. They don\'t need an account to take it.',
      canContinue: start === 'build',
      body: (
        <div className="grid gap-3">
          <Choice selected={start === 'role'} onClick={() => { setStart('role'); setPack(null) }} title="Ready-made test for a role"
            hint="Sales, management and more. We set the questions and rank your applicants for you." badge={<span className="rounded-full bg-leaf-soft px-2.5 py-0.5 text-xs font-bold text-leaf">Recommended</span>} />
          {start === 'role' && (
            <div className="space-y-4 pl-1">
              <RoleTestPicker jobTitle="" value={pack} onChange={setPack} />
              {pack && <Button type="button" disabled={busy} onClick={() => void createFromPack()}>{busy ? 'Creating…' : 'Create the test and get the link'}</Button>}
              {error && <p role="alert" className="font-semibold text-accent">{error}</p>}
            </div>
          )}
          <Choice selected={start === 'build'} onClick={() => { setStart('build'); setI((n) => n + 1) }} title="Build my own" hint="Pick the role, level, number of questions and topics. Takes about a minute." />
          <Choice selected={start === 'pick'} onClick={() => { setStart('pick'); navigate('/app/tests/pick') }} title="Use one of ours" hint="Ready-made tests, written by our team" />
        </div>
      ),
    },
    {
      key: 'track',
      title: 'Who are you hiring?',
      canContinue: Boolean(track) && roleOk && (!isOther || roleText.length >= OTHER_MIN),
      body: (
        <div className="grid gap-3">
          {TRACKS.map((t) => <Choice key={t.value} selected={track === t.value} onClick={() => { setTrack(t.value); setTopics([]); if (t.value !== 'other') setI((n) => n + 1) }} title={t.label} hint={t.hint} />)}
          {isOther && (
            <div className="rounded-2xl border border-line bg-white p-5">
              <label htmlFor="other-role" className="font-semibold">What is the role called?</label>
              <input id="other-role" autoFocus autoComplete="off" maxLength={OTHER_MAX} placeholder="e.g. Product designer" value={otherRole}
                onChange={(e) => setOtherRole(e.target.value)}
                className="mt-2 block w-full rounded-2xl border border-line bg-white px-4 py-3 text-base outline-none focus:border-ink" />
              <p className="mt-2 text-sm text-muted">Candidates see this on the test. You'll write the questions yourself in a few steps, so they match exactly what this role needs.</p>
              {roleText.length >= OTHER_MIN && !roleOk && <p role="alert" className="mt-2 text-sm font-semibold text-accent">Frontend, Backend and Data analyst are in the list above. Pick one of those, or name a different role.</p>}
            </div>
          )}
        </div>
      ),
    },
    {
      key: 'level',
      title: 'How experienced should they be?',
      help: 'Questions are written for each level, so this decides what they get.',
      canContinue: Boolean(level),
      body: (
        <div className="grid gap-3 sm:grid-cols-2">
          {LEVELS.map((l) => <Choice key={l.value} selected={level === l.value} onClick={() => { setLevel(l.value); setTopics([]); setI((n) => n + 1) }} title={l.label} hint={l.hint} />)}
        </div>
      ),
    },
    !isOther && {
      key: 'source',
      title: 'Where should the questions come from?',
      help: 'Either way, the questions are real-life situations, not trivia.',
      canContinue: Boolean(source),
      body: <div className="grid gap-3">{SOURCES.map((o) => <Choice key={o.value} selected={source === o.value} onClick={() => { setSource(o.value); setI((n) => n + 1) }} title={o.label} hint={o.hint} />)}</div>,
    },
    useOurs && {
      key: 'samples',
      title: 'Here\'s the kind of question they\'ll get',
      help: 'A few real examples for this role and level. Answers are hidden, just like candidates see them.',
      canContinue: Boolean(summary.data?.ready),
      nextLabel: 'Looks good',
      body: summary.isLoading || samples.isLoading ? <p className="text-muted">Loading examples…</p> : !summary.data?.ready ? (
        <div className="rounded-2xl bg-accent-soft p-5">
          <p className="font-semibold">We don't have {labelOf(LEVELS, level).toLowerCase()} {roleName.toLowerCase()} questions yet.</p>
          <p className="mt-1 text-muted">Try another level, or <button type="button" className="font-semibold text-ink underline" onClick={() => navigate('/app/tests/pick')}>use one of our ready-made tests</button>.</p>
        </div>
      ) : (
        <div className="space-y-4">
          {samples.data?.map((q, n) => (
            <article key={n} className="rounded-3xl border border-line bg-white p-5">
              <div className="flex flex-wrap gap-1.5">
                <span className="rounded-full bg-chip px-2.5 py-0.5 text-xs font-semibold text-muted">Example {n + 1}</span>
                <span className="rounded-full bg-chip px-2.5 py-0.5 text-xs font-semibold text-muted"><Stars level={q.difficulty} size={12} /></span>
                {q.topics.slice(0, 3).map((t) => <span key={t} className="rounded-full bg-chip px-2.5 py-0.5 text-xs font-semibold text-muted">{t}</span>)}
              </div>
              {q.scenario && <p className="mt-3 rounded-2xl bg-paper p-3 text-sm leading-relaxed text-muted"><Rich text={q.scenario} /></p>}
              <p className="mt-3 font-semibold leading-snug"><Rich text={q.prompt} /></p>
              <ul className="mt-3 space-y-1.5">
                {q.options.map((o) => (
                  <li key={o.id} className="flex items-start gap-2.5 text-sm"><span className="mt-0.5 h-4 w-4 shrink-0 rounded-full border border-muted/50" /><Rich className="min-w-0" text={o.text} /></li>
                ))}
              </ul>
            </article>
          ))}
        </div>
      ),
    },
    useOurs && {
      key: 'questions',
      title: 'How many questions?',
      help: 'This is the total number of questions in the test, about a minute and a half each. 10 is a good start.',
      canContinue: Boolean(count) && !tooMany,
      body: (
        <div className="space-y-7">
          <div className="flex flex-wrap gap-2.5">
            {COUNTS.map((c) => <Round key={c} on={count === c} disabled={c > have} onClick={() => setCount(c)}>{c}</Round>)}
          </div>
          {summary.data && summary.data.topics.length > 0 && (
            <div>
              <p className="font-semibold">Focus on certain topics? <span className="font-normal text-muted">Optional. Leave empty for a bit of everything.</span></p>
              <div className="mt-3 flex flex-wrap gap-2">
                {summary.data.topics.map((t) => {
                  const on = topics.includes(t.topic)
                  return (
                    <button key={t.topic} type="button" aria-pressed={on} onClick={() => setTopics(on ? topics.filter((x) => x !== t.topic) : [...topics, t.topic])}
                      className={`rounded-full border px-3.5 py-1.5 text-sm font-semibold transition ${on ? 'border-ink bg-ink text-paper' : 'border-line bg-white hover:border-ink'}`}>
                      {t.topic}
                    </button>
                  )
                })}
              </div>
            </div>
          )}
          <p className="min-h-5 text-sm font-semibold text-accent" aria-live="polite">
            {!available.isFetching && tooMany ? `We can't fill ${count} questions with ${topics.length ? 'just these topics' : 'this level yet'}. Pick fewer questions${topics.length ? ' or more topics' : ''}.` : ''}
          </p>
        </div>
      ),
    },
    useOurs && {
      key: 'mix',
      title: 'How hard should it be?',
      help: `Compared with other ${(labelOf(LEVELS, level) || 'this').toLowerCase().replace(/-level$/, '')} level questions. If there aren't enough at one difficulty we fill in with the next closest.`,
      canContinue: true,
      body: <div className="grid gap-3">{MIX.map((m) => <Choice key={m.value} badge={m.value ? <Stars level={m.value} word={false} /> : undefined} selected={mix === m.value} onClick={() => { setMix(m.value); setI((n) => n + 1) }} title={m.label} hint={m.hint} />)}</div>,
    },
    useMine && {
      key: 'write',
      title: src === 'both' ? 'Now add your own questions' : 'Write your questions',
      help: isOther ? `You know this role best. Write each question as a real-life situation, a question and the answers. Add as many as you like, up to 20.` : 'Same format as ours: a real-life situation, a question and the answers. Add as many as you like, up to 20.',
      canContinue: custom.length > 0 && !editingOwn,
      body: <CustomQuestions value={custom} onChange={setCustom} onEditing={setEditingOwn} />,
    },
    {
      key: 'time',
      title: 'How long do they get?',
      help: count ? `For ${count} questions we suggest ${Math.max(10, Math.round((count * 1.5) / 5) * 5)} minutes.` : undefined,
      canContinue: timeOk,
      body: (
        <div className="space-y-5">
          <div className="flex flex-wrap gap-2.5">{TIMES.map((m) => <Round key={m} on={timeText === '' && (duration ?? 0) === m} onClick={() => { setTimeText(''); setDuration(m || null) }}>{m ? `${m} min` : 'No time limit'}</Round>)}</div>
          <div>
            <label htmlFor="custom-time" className="text-sm font-semibold">Or type your own, in minutes</label>
            <div className="mt-1.5 flex items-center gap-3">
              <input id="custom-time" inputMode="numeric" autoComplete="off" placeholder="e.g. 25" value={timeText}
                onChange={(e) => {
                  const v = e.target.value.replace(/\D/g, '').slice(0, 3)
                  setTimeText(v)
                  const n = Number(v)
                  if (v && n >= MIN_TIME && n <= MAX_TIME) setDuration(n)
                }}
                aria-invalid={!timeOk}
                className="w-32 rounded-2xl border border-line bg-white px-4 py-3 text-base outline-none focus:border-ink" />
              <span className="text-muted">minutes</span>
            </div>
            {!timeOk && <p role="alert" className="mt-2 text-sm font-semibold text-accent">Enter a time between {MIN_TIME} and {MAX_TIME} minutes.</p>}
          </div>
        </div>
      ),
    },
    {
      key: 'pass',
      title: 'What score counts as a pass?',
      help: 'You still see everyone\'s score. This just marks who passed.',
      canContinue: true,
      body: <div className="flex flex-wrap gap-2.5">{MARKS.map((m) => <Round key={m} on={passMark === m} onClick={() => setPassMark(m)}>{m}%</Round>)}</div>,
    },
    {
      key: 'retakes',
      title: 'Can candidates retake it?',
      help: 'Each retake is a fresh attempt on the same questions. You see everyone\'s best score. A candidate is always asked to confirm before retaking.',
      canContinue: retakeOk,
      body: (
        <div className="space-y-5">
          <div className="flex flex-wrap gap-2.5">{RETAKES.map((n) => <Round key={n} on={retakeText === '' && retakes === n} onClick={() => { setRetakeText(''); setRetakes(n) }}>{n === 0 ? 'No retakes' : n === 1 ? '1 retake' : `${n} retakes`}</Round>)}</div>
          <div>
            <label htmlFor="custom-retakes" className="text-sm font-semibold">Or type how many retakes (0 to 9)</label>
            <input id="custom-retakes" inputMode="numeric" autoComplete="off" placeholder="e.g. 5" value={retakeText}
              onChange={(e) => {
                const v = e.target.value.replace(/\D/g, '').slice(0, 1)
                setRetakeText(v)
                if (v !== '') setRetakes(Number(v))
              }}
              className="mt-1.5 block w-32 rounded-2xl border border-line bg-white px-4 py-3 text-base outline-none focus:border-ink" />
          </div>
        </div>
      ),
    },
    {
      key: 'share',
      title: 'Want job seekers on JobPrep to find it too?',
      help: 'Anyone with your link can always take it, no account needed. This just gets more of the right people in front of it.',
      canContinue: shareChosen,
      body: (
        <div className="grid gap-3">
          <Choice selected={shareChosen && listed} onClick={() => { setListed(true); setShareChosen(true) }} title="Yes, show it to job seekers (recommended)"
            hint="It appears on the Tests page with your company name, and job seekers whose role or skills match are emailed about it." />
          <Choice selected={shareChosen && !listed} onClick={() => { setListed(false); setShareChosen(true) }} title="No, only people I send the link to"
            hint="Private. Share it in a job post, an email or a message." />
          <p className="text-sm text-muted">You can change this any time from your tests list.</p>
        </div>
      ),
    },
    {
      key: 'name',
      title: 'Last thing: give it a name',
      help: 'Candidates see this at the top of the test.',
      canContinue: shownTitle.trim().length > 0,
      body: (
        <div className="space-y-6">
          <input autoFocus aria-label="Test name" maxLength={120} value={shownTitle}
            onChange={(e) => { setTitleTouched(true); setTitle(e.target.value) }}
            className="w-full rounded-2xl border border-line bg-white px-5 py-4 text-xl font-semibold outline-none focus:border-ink" />
          {useMine && (
            <div className="flex items-start justify-between gap-5 rounded-2xl border border-line bg-white p-5">
              <div>
                <p id="ai-ok-label" className="font-semibold leading-snug">Help JobPrep write better questions</p>
                <p className="mt-1 text-sm text-muted">Let us use the questions and answers you wrote to train our AI to write new ones. Nothing about your company or your candidates is used. Your test works the same either way.</p>
              </div>
              <button type="button" role="switch" aria-checked={aiOk} aria-labelledby="ai-ok-label" onClick={() => setAiOk(!aiOk)}
                className={`relative mt-0.5 h-8 w-14 shrink-0 rounded-full transition ${aiOk ? 'bg-leaf' : 'bg-muted/40'}`}>
                <span className={`absolute top-1 h-6 w-6 rounded-full bg-white transition-all ${aiOk ? 'left-7' : 'left-1'}`} />
              </button>
            </div>
          )}
          {error === 'FREE_LIMIT' || error === 'PRO_LIMIT' ? <LimitNotice error={error} /> : error ? <p role="alert" className="font-semibold text-accent">{error}</p> : null}
        </div>
      ),
    },
  ] as (WizardStep | false)[]).filter((x): x is WizardStep => Boolean(x))

  const at = (k: string) => { const n = steps.findIndex((x) => x.key === k); return n !== -1 && i >= n }
  const total = (useOurs ? count ?? 0 : 0) + (useMine ? custom.length : 0)
  const qStep = src === 'mine' ? 'write' : 'questions'
  const qText = [useOurs && count ? `${count} from our bank` : '', useMine && custom.length ? `${custom.length} written by you` : ''].filter(Boolean).join(' + ')

  return (
    <Wizard
      heading="New test"
      steps={steps}
      index={i}
      onIndex={(n) => { setError(''); setI(n) }}
      onCancel={() => navigate('/app/tests')}
      lastActions={<Button type="button" disabled={busy || !shownTitle.trim() || tooMany || (useMine && custom.length === 0)} onClick={() => void create()}>{busy ? 'Creating…' : 'Create test and get the link'}</Button>}
      preview={
        <div className="rounded-3xl border border-line bg-white p-6">
          <p className={`text-xl font-extrabold leading-tight tracking-tight ${i >= 1 ? '' : 'text-muted/60'}`}>{i >= 1 ? shownTitle : 'Your test'}</p>
          <div className="mt-3 flex flex-wrap gap-1.5">
            {track && roleName && <span className="rounded-full bg-ink px-2.5 py-0.5 text-xs font-semibold text-paper">{roleName}</span>}
            {level && <span className="rounded-full bg-chip px-2.5 py-0.5 text-xs font-semibold text-muted">{labelOf(LEVELS, level)}</span>}
          </div>
          <dl className="mt-5 space-y-2.5 text-sm">
            {[
              ['Questions', at(qStep) && total > 0 ? `${total} question${total === 1 ? '' : 's'}${qText && src === 'both' ? ` (${qText})` : ''}` : '—'],
              ...(useOurs ? [
                ['Topics', at('questions') ? (topics.length ? topics.join(', ') : 'A bit of everything') : '—'],
                ['Difficulty', at('mix') ? labelOf(MIX, mix) : '—'],
              ] : []),
              ['Time limit', at('time') ? (duration ? `${duration} minutes` : 'None') : '—'],
              ['Pass mark', at('pass') ? `${passMark}%` : '—'],
              ['Retakes', at('retakes') ? (retakes === 0 ? 'None' : String(retakes)) : '—'],
              ['Who can find it', at('share') && shareChosen ? (listed ? 'Listed for job seekers' : 'Link only') : '—'],
            ].map(([k, v]) => (
              <div key={k} className="flex justify-between gap-4">
                <dt className="text-muted">{k}</dt>
                <dd className={`text-right font-semibold ${v === '—' ? 'text-muted/50' : ''}`}>{v}</dd>
              </div>
            ))}
          </dl>
          <div className="mt-5 border-t border-line pt-4 text-sm text-muted">
            {i >= steps.length - 1 ? 'Ready. Once created you get a link to send candidates, and their scores show up on the test page.' : 'Your test builds up here as you answer.'}
          </div>
        </div>
      }
    />
  )
}
