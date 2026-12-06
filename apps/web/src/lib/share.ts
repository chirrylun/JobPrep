import { useQuery } from '@tanstack/react-query'
import { rpc } from './tests'

export type SharePreview = {
  code: string; name: string; percent: number; title: string; mode: 'practice' | 'real'; track: string; level: string
  minutes: number | null; difficulty: number | null; questions: number; company: string | null; slug: string | null
  template_id: string | null; open: boolean; plays: number; beaten: number
} | null
export type ShareState = { eligible: boolean; share: SharePreview } | null
export type KindOfShare = 'c' | 'r'

const API = ((import.meta.env.VITE_API_URL as string | undefined) ?? '').trim().replace(/\/$/, '')

export const useSharePreview = (code: string) =>
  useQuery({ queryKey: ['share', code], queryFn: () => rpc<SharePreview>('share_preview', { p_code: code }), enabled: !!code, retry: false })
export const useShareState = (attempt: string | undefined) =>
  useQuery({ queryKey: ['share-state', attempt], queryFn: () => rpc<ShareState>('share_state', { p_attempt: attempt }), enabled: !!attempt })
export const useAttemptChallenge = (attempt: string | undefined) =>
  useQuery({ queryKey: ['attempt-challenge', attempt], queryFn: () => rpc<{ code: string; name: string; percent: number } | null>('attempt_challenge', { p_attempt: attempt }), enabled: !!attempt })

export const createShare = (attempt: string, name: string) => rpc<NonNullable<SharePreview>>('create_share', { p_attempt: attempt, p_name: name })
export const joinChallenge = (code: string, attempt: string) => rpc<void>('join_challenge', { p_code: code, p_attempt: attempt }).catch(() => undefined)

// On the live site, links and pictures go through the site's own address (Vercel forwards /s and /share to the API),
// so people see jobsprep.online and never the API's address. Anywhere else they go straight to the API.
const onSite = () => /(^|\.)jobsprep\.online$/.test(window.location.hostname)
const base = () => (onSite() ? window.location.origin : API)

/** The link people send. Goes through the API so chats show the picture. */
export const shareLink = (code: string, k: KindOfShare) => (base() ? `${base()}/s/${code}?k=${k}` : `${window.location.origin}/${k}/${code}`)
export const shareImage = (code: string, k: KindOfShare, size: 'og' | 'square' = 'og', download = false) =>
  base() ? `${base()}/share/${code}/image.png?k=${k}&size=${size}${download ? '&download=1' : ''}` : null

export const tierOf = (p: number) => (p >= 90 ? 'Excellent' : p >= 75 ? 'Great job' : p >= 60 ? 'Good' : p >= 40 ? 'Good try' : 'You can do better')

export const shareText = (s: NonNullable<SharePreview>, k: KindOfShare) =>
  k === 'c' ? `I scored ${s.percent}% on "${s.title}" on jobsprep. Think you can beat it?` : `I scored ${s.percent}% on "${s.title}" on jobsprep.`

const KEY = 'jobprep.challenge.v1'
/** Remember which share link started this attempt, in case the sign-up happens in between. */
export const rememberChallenge = (code: string) => { try { sessionStorage.setItem(KEY, code) } catch { /* ignore */ } }
export const takeChallengeCode = (): string | null => { try { return sessionStorage.getItem(KEY) } catch { return null } }
export const forgetChallenge = () => { try { sessionStorage.removeItem(KEY) } catch { /* ignore */ } }

/** Tell us what was done with a share (for the admin overview). Never blocks or fails the person. */
export const logShare = (code: string, kind: KindOfShare, channel: 'create' | 'native' | 'copy' | 'whatsapp' | 'x' | 'linkedin' | 'image') =>
  rpc<void>('log_share_event', { p_code: code, p_kind: kind === 'c' ? 'challenge' : 'result', p_channel: channel }).catch(() => undefined)
