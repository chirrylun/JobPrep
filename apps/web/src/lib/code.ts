import { call } from './sim'

/** What the server lets the candidate see of one problem. No hidden checks, no reference answer. */
export type CodeProblem = {
  id: string; title: string; prompt: string; starter: string; language: 'javascript' | 'sql'
  entry?: string; examples?: { args: unknown[]; expected: unknown }[]; setup?: string
  code: string; submitted: boolean; runsLeft: number
}
export type CodeView = { secondsLeft: number | null; problems: CodeProblem[] }
export type CodeCheck = { index: number; name: string; status: 'pass' | 'fail' | 'error' | 'timeout'; detail?: { input?: unknown; expected?: unknown; got?: unknown; message?: string } }
export type CodeRun = { score: number; passed: number; total: number; checks: CodeCheck[]; output: string[]; message?: string }

const base = (ta: string, m: number) => `/code/${ta}/${m}`
export const codeView = (ta: string, m: number) => call<CodeView>('GET', base(ta, m))
export const codeSave = (ta: string, m: number, i: number, code: string) => call<{ saved: boolean }>('POST', `${base(ta, m)}/${i}/save`, { code })
export const codeRun = (ta: string, m: number, i: number, code: string) => call<CodeRun>('POST', `${base(ta, m)}/${i}/run`, { code })
export const codeSubmit = (ta: string, m: number, i: number, code: string) => call<{ submitted: boolean }>('POST', `${base(ta, m)}/${i}/submit`, { code })
export const codeFinish = (ta: string, m: number) => call<{ score: number }>('POST', `${base(ta, m)}/finish`)
