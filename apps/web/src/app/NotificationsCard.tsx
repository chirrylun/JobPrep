import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useToast } from '../components/toastContext'
import { Card } from './Card'

type Prefs = { new_tests: boolean; new_practice: boolean; profile_views: boolean; promos?: boolean }
type Views = { pro: boolean; total: number; recent: { name: string; company: string | null; first_viewed_at: string; views: number }[] }

const ROWS: { key: keyof Prefs; title: string; text: string }[] = [
  { key: 'new_tests', title: 'Tests from recruiters', text: 'When a recruiter lists a test that fits your role or skills.' },
  { key: 'new_practice', title: 'New practice', text: 'When we add a practice set that fits your role or skills.' },
  { key: 'profile_views', title: 'Profile views', text: 'The first time a recruiter looks at your profile.' },
  { key: 'promos', title: 'Updates and offers', text: 'Reminders to finish your profile, news and the occasional offer.' },
]

/** Email switches, and who has looked at the profile (names are for Pro). */
export default function NotificationsCard() {
  const qc = useQueryClient()
  const toast = useToast()
  const prefs = useQuery({
    queryKey: ['notification-prefs'],
    queryFn: async () => (await supabase!.rpc('my_notification_prefs')).data as Prefs,
  })
  const views = useQuery({
    queryKey: ['my-profile-views'],
    queryFn: async () => (await supabase!.rpc('my_profile_views')).data as Views,
  })

  async function flip(key: keyof Prefs) {
    if (!prefs.data) return
    const next = { ...prefs.data, [key]: !(prefs.data[key] ?? true) }
    qc.setQueryData(['notification-prefs'], next)
    const { error } = key === 'promos'
      ? await supabase!.rpc('set_promos', { p_on: next.promos ?? true })
      : await supabase!.rpc('set_notification_prefs', {
          p_new_tests: next.new_tests, p_new_practice: next.new_practice, p_profile_views: next.profile_views,
        })
    if (error) {
      toast.error('Could not save that', 'Check your connection and try again.')
      void qc.invalidateQueries({ queryKey: ['notification-prefs'] })
    }
  }

  const v = views.data
  return (
    <Card title="Emails">
      <div id="views" className="scroll-mt-24 space-y-4">
        {ROWS.map((r) => (
          <div key={r.key} className="flex items-center justify-between gap-4">
            <div><p className="font-semibold leading-snug">{r.title}</p><p className="text-sm text-muted">{r.text}</p></div>
            <button
              type="button" role="switch" aria-checked={prefs.data?.[r.key] ?? true} aria-label={r.title}
              disabled={!prefs.data} onClick={() => void flip(r.key)}
              className={`relative h-7 w-12 shrink-0 rounded-full transition disabled:opacity-50 ${prefs.data?.[r.key] ?? true ? 'bg-leaf' : 'bg-muted/40'}`}
            >
              <span className={`absolute top-1 h-5 w-5 rounded-full bg-white transition-all ${prefs.data?.[r.key] ?? true ? 'left-6' : 'left-1'}`} />
            </button>
          </div>
        ))}
        {v && (
          <div className="border-t border-line pt-4">
            <p className="font-semibold">Recruiters who looked at you</p>
            {v.total === 0 && <p className="text-sm text-muted">No one yet.</p>}
            {v.total > 0 && !v.pro && (
              <p className="text-sm text-muted">{v.total} {v.total === 1 ? 'recruiter has' : 'recruiters have'} looked at your profile. <Link to="/app/billing" className="font-semibold text-ink underline">Go Pro</Link> to see who.</p>
            )}
            {v.pro && v.recent.length > 0 && (
              <ul className="mt-2 divide-y divide-line text-sm">
                {v.recent.map((r, i) => (
                  <li key={i} className="flex justify-between gap-3 py-2">
                    <span><b>{r.name}</b>{r.company ? <span className="text-muted"> · {r.company}</span> : null}</span>
                    <span className="text-muted">{new Date(r.first_viewed_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </div>
    </Card>
  )
}
