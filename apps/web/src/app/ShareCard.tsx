import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { Button } from '../components/Button'
import { firstName } from '../onboarding/steps'
import { useAccountState } from '../lib/useAccount'
import { createShare, logShare, shareImage, shareLink, shareText, useShareState } from '../lib/share'
import type { KindOfShare, SharePreview } from '../lib/share'
import { Card, Kicker } from './Card'

const NAME_KEY = 'jobprep.sharename.v1'
const input = 'w-full rounded-2xl border border-line bg-white px-4 py-2.5 text-base outline-none focus:border-ink'
const link = 'rounded-full border border-line bg-white px-4 py-2 text-sm font-semibold hover:bg-chip'

/** After a finished test: send the score to a friend, or dare them to beat it. */
export default function ShareCard({ attemptId, percent }: { attemptId: string; percent: number }) {
  const qc = useQueryClient()
  const state = useShareState(attemptId)
  const acct = useAccountState().data
  const own = acct?.status === 'ready' ? acct.account.roles.seeker?.answers : undefined
  const [typed, setTyped] = useState<string | null>(null)
  const saved = (() => { try { return localStorage.getItem(NAME_KEY) ?? '' } catch { return '' } })()
  const name = typed ?? (saved || (own ? firstName(own) : ''))
  const [made, setMade] = useState<NonNullable<SharePreview> | null>(null)
  const [kind, setKind] = useState<KindOfShare>('c')
  const [busy, setBusy] = useState(false)
  const [copied, setCopied] = useState(false)
  const [error, setError] = useState('')

  if (!state.data?.eligible) return null
  const share = made ?? state.data.share

  async function go(k: KindOfShare) {
    setBusy(true); setError(''); setKind(k)
    try {
      const s = await createShare(attemptId, name.trim())
      try { localStorage.setItem(NAME_KEY, name.trim()) } catch { /* private mode */ }
      setMade(s)
      void logShare(s.code, k, 'create')
      void qc.invalidateQueries({ queryKey: ['share-state', attemptId] })
      const url = shareLink(s.code, k)
      if (typeof navigator.share === 'function' && window.matchMedia('(pointer: coarse)').matches) {
        try { await navigator.share({ title: s.title, text: shareText(s, k), url }); void logShare(s.code, k, 'native') } catch { /* closed the sheet */ }
      }
    } catch {
      setError('Could not make your link. Please try again.')
    }
    setBusy(false)
  }

  const k = kind
  const url = share ? shareLink(share.code, k) : ''
  const text = share ? shareText(share, k) : ''
  const img = share ? shareImage(share.code, k) : null
  const copy = async () => {
    try { await navigator.clipboard.writeText(url); setCopied(true); if (share) void logShare(share.code, k, 'copy'); setTimeout(() => setCopied(false), 1800) } catch { window.prompt('Copy this link', url) }
  }

  return (
    <Card className="mt-6">
      <Kicker>Share</Kicker>
      <h2 className="mt-2 text-2xl leading-tight">Send your score to a friend</h2>
      <p className="mt-1 text-muted">Dare them to beat {percent}%, or just show them how you did.</p>

      <div className="mt-5">
        <label htmlFor="share-name" className="text-sm font-semibold">Name on the card <span className="font-normal text-muted">first name is fine</span></label>
        <input id="share-name" maxLength={24} value={name} onChange={(e) => setTyped(e.target.value)} placeholder="Your name" className={`${input} mt-1.5 max-w-xs`} />
      </div>

      <div className="mt-4 flex flex-wrap gap-3">
        <Button disabled={busy} onClick={() => void go('c')}>{busy && k === 'c' ? 'One moment…' : 'Challenge a friend'}</Button>
        <Button variant="ghost" disabled={busy} onClick={() => void go('r')}>Share my result</Button>
      </div>
      {error && <p role="alert" className="mt-3 text-sm font-semibold text-accent">{error}</p>}

      {share && (
        <div className="mt-6 space-y-4 border-t border-line pt-5">
          {img && <img src={img} alt={`Your score card: ${share.percent}%`} width={1200} height={630} className="w-full max-w-lg rounded-2xl border border-line" />}
          <div className="flex max-w-lg items-center gap-2">
            <input readOnly aria-label="Your link" value={url} onFocus={(e) => e.currentTarget.select()} className={`${input} text-sm`} />
            <Button variant="ghost" className="!px-5 !py-2.5" onClick={() => void copy()}>{copied ? 'Copied' : 'Copy'}</Button>
          </div>
          <div className="flex flex-wrap gap-2">
            <a className={link} target="_blank" rel="noreferrer" onClick={() => void logShare(share.code, k, 'whatsapp')} href={`https://wa.me/?text=${encodeURIComponent(`${text} ${url}`)}`}>WhatsApp</a>
            <a className={link} target="_blank" rel="noreferrer" onClick={() => void logShare(share.code, k, 'x')} href={`https://twitter.com/intent/tweet?text=${encodeURIComponent(text)}&url=${encodeURIComponent(url)}`}>X</a>
            <a className={link} target="_blank" rel="noreferrer" onClick={() => void logShare(share.code, k, 'linkedin')} href={`https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(url)}`}>LinkedIn</a>
            {shareImage(share.code, k, 'square', true) && <a className={link} onClick={() => void logShare(share.code, k, 'image')} href={shareImage(share.code, k, 'square', true)!} download>Save image</a>}
          </div>
          {share.plays > 0 && (
            <p className="text-sm font-semibold text-leaf">
              {share.plays} {share.plays === 1 ? 'person has' : 'people have'} taken your challenge{share.beaten > 0 ? `. ${share.beaten} beat you.` : '. No one has beaten you yet.'}
            </p>
          )}
        </div>
      )}
    </Card>
  )
}
