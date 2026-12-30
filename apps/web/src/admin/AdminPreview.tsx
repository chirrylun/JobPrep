import { useMemo, useState } from 'react'
import { Navigate, useParams, useSearchParams } from 'react-router-dom'
import { Button } from '../components/Button'
import { Card } from '../app/Card'
import { CodePlayer } from '../app/CodePlayer'
import type { PlayerApi } from '../app/CodePlayer'
import { useAdminGate } from '../lib/adminAuth'
import { STAGE_LEVELS, previewPack, previewRun } from '../lib/packsAdmin'
import type { StageLevel } from '../lib/packsAdmin'

/** The candidate's own screens for a role, with nothing saved anywhere. Shown inside a frame on the Roles page, so phone width is a real phone width. */
export default function AdminPreview() {
  const gate = useAdminGate()
  const { slug = '' } = useParams()
  const [q] = useSearchParams()
  const skills = useMemo(() => (q.get('skills') ?? '').split(',').filter(Boolean), [q])
  const level = (STAGE_LEVELS.find((l) => l.id === q.get('level'))?.id ?? 'mid') as StageLevel
  const [round, setRound] = useState(0)
  const [ended, setEnded] = useState(false)

  const api = useMemo<PlayerApi>(() => {
    const kitOf = new Map<string, string>()
    return {
      view: async () => { const v = await previewPack(slug, skills, level); v.stages.forEach((s) => kitOf.set(s.id, (s as unknown as { kit: string }).kit)); return v },
      save: async () => ({ saved: true }),
      run: (stage, code) => previewRun(slug, kitOf.get(stage) ?? '', stage, code),
      submit: async () => ({ submitted: true }),
      finish: async () => ({ done: true }),
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- a new round starts a fresh view
  }, [slug, skills, level, round])

  if (gate.status === 'loading') return <p className="p-6 text-center text-muted">One moment…</p>
  if (gate.status !== 'ok') return <Navigate to="/admin/login" replace />
  if (ended) return (
    <main className="mx-auto max-w-md p-6 pt-16 text-center">
      <Card><h1 className="text-xl font-extrabold">End of the preview</h1>
        <p className="mt-2 text-muted">A candidate would now see the marking screen and then their result. Nothing from this preview was saved.</p>
        <Button className="mt-5" onClick={() => { setEnded(false); setRound((n) => n + 1) }}>Start again</Button></Card>
    </main>
  )
  return (
    <main className="px-4 py-5 sm:px-6">
      <CodePlayer key={round} ta="preview" module={0} title={q.get("name") ?? "Preview"} kicker="Hands-on test" api={api} preview onDone={() => setEnded(true)} />
    </main>
  )
}
