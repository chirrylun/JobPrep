import { call } from './sim'

/** What the server lets the candidate see of a project's stages. No hidden checks, model solutions, planted bugs or skill names. */
type Common = { id: string; title: string; intro?: string; submitted: boolean; runsLeft: number }
export type Stage =
  | (Common & { kind: 'read'; code: string; entry: string; calls: unknown[][]; saved: { answers?: string[] } | null })
  | (Common & { kind: 'review'; code: string; prompt: string; saved: { lines?: number[] } | null })
  | (Common & { kind: 'fix' | 'build'; prompt: string; entry: string; starter: string; examples: { args: unknown[]; expected: unknown }[] })
  | (Common & { kind: 'component'; prompt: string; entry: string; starter: string; checks: string[]; preview: { props: Record<string, unknown>; net: { url: string; method?: string; json?: unknown; status?: number; delay?: number; fail?: boolean }[] } })
  | (Common & { kind: 'test'; prompt: string; code: string; entry: string; maxCases: number; saved: { cases?: { args: unknown[]; expected: unknown }[] } | null })
export type CodeView = { id: string; title: string; secondsLeft: number | null; stages: Stage[] }
export type CodeCheck = { index: number; name: string; status: 'pass' | 'fail' | 'error' | 'timeout'; detail?: { input?: unknown; expected?: unknown; got?: unknown; message?: string } }
export type CodeRun = { checks: CodeCheck[]; output: string[]; message?: string }

const base = (ta: string, m: number) => `/kit/${ta}/${m}`
export const codeView = (ta: string, m: number) => call<CodeView>('GET', base(ta, m))
export const codeSave = (ta: string, m: number, stage: string, answer: unknown) => call<{ saved: boolean }>('POST', `${base(ta, m)}/${stage}/save`, { answer })
export const codeRun = (ta: string, m: number, stage: string, code: string) => call<CodeRun>('POST', `${base(ta, m)}/${stage}/run`, { code })
export const codeSubmit = (ta: string, m: number, stage: string, answer: unknown) => call<{ submitted: boolean }>('POST', `${base(ta, m)}/${stage}/submit`, { answer })
export const codeFinish = (ta: string, m: number) => call<{ done: boolean }>('POST', `${base(ta, m)}/finish`)
