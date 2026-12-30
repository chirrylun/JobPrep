import { call } from './sim'

export type KitListRow = { slug: string; title: string; track: string; latest: number; status: string; published: number | null; minutes: number }
export type Finding = { stage?: string; message: string }
export type KitReport = { ok: boolean; problems: Finding[]; warnings: Finding[]; skillUnits: Record<string, number>; timings: Record<string, number> }
export type KitSaved = { ok: true; slug: string; version: number; status: string; report: KitReport }
export type KitSaveFail = { ok: false; report: KitReport }
export type PreviewStage = { id: string; title: string; intro?: string; kind: string; prompt?: string }
export type KitPreview = { title: string; stages: PreviewStage[]; secondsLeft: number | null }

export const KITS_KEY = ['admin', 'kits'] as const
export const listKits = () => call<{ kits: KitListRow[] }>('GET', '/admin/kits').then((r) => r.kits)
export const getKit = (slug: string) => call<{ version: number; status: string; content: unknown }>('GET', `/admin/kits/${slug}`)
export const getExample = () => call<unknown>('GET', '/admin/kits/example')
export const checkKitFile = (content: unknown) => call<KitReport>('POST', '/admin/kits/check', { content })
export const saveKit = (content: unknown, publish: boolean) => call<KitSaved | KitSaveFail>('POST', '/admin/kits/save', { content, publish })
export const retireKit = (slug: string) => call<{ ok: true }>('POST', `/admin/kits/${slug}/retire`)
export const previewKit = (content: unknown) => call<KitPreview>('POST', '/admin/kits/preview', { content })

/** Gives a project's JSON to the browser as a file. */
export function downloadJson(name: string, data: unknown) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }))
  const a = document.createElement('a')
  a.href = url; a.download = name; a.click()
  URL.revokeObjectURL(url)
}
