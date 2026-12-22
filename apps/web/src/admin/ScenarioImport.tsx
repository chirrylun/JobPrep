import { useRef, useState } from 'react'
import { Button } from '../components/Button'
import { readWorkbook } from '../lib/sheet'
import { compileWorkbook } from '../../../../packages/sim/src/sheet'
import type { RoleInfo } from '../../../../packages/sim/src/sheet'

export type Imported = { scenario: Record<string, unknown> & { id: string; title: string }; role?: RoleInfo }

/**
 * Reads a filled-in scenario workbook (.xlsx) and turns it into a scenario.
 * Says by sheet and row what to fix. The parent decides what to do with a good result.
 */
export function ScenarioImport({ label = 'Import from a sheet', disabled, onImported }: { label?: string; disabled?: boolean; onImported: (i: Imported) => void | Promise<void> }) {
  const ref = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  const [errors, setErrors] = useState<string[]>([])

  async function pick(file: File | undefined) {
    if (!file) return
    setBusy(true); setErrors([])
    try {
      if (!file.name.toLowerCase().endsWith('.xlsx')) throw new Error('Choose an Excel file (.xlsx). Scenarios need several sheets, so a .csv will not work.')
      const wb = await readWorkbook(file)
      const r = compileWorkbook(wb)
      if (!r.ok) setErrors(r.errors)
      else await onImported({ scenario: r.scenario as Imported['scenario'], role: r.role })
    } catch (e) {
      setErrors([e instanceof Error ? e.message : 'Could not read that file.'])
    }
    setBusy(false)
    if (ref.current) ref.current.value = ''
  }

  return (
    <div>
      <div className="flex flex-wrap items-center gap-3">
        <input ref={ref} type="file" accept=".xlsx" className="sr-only" aria-label="Scenario sheet" onChange={(e) => void pick(e.target.files?.[0])} />
        <Button type="button" variant="ghost" disabled={disabled || busy} onClick={() => ref.current?.click()}>{busy ? 'Reading…' : label}</Button>
        <span className="text-sm text-muted">
          Example sheets:{' '}
          <a className="font-semibold underline" href="/templates/scenarios/sales-lead.xlsx" download>Sales Lead</a>
          {' · '}
          <a className="font-semibold underline" href="/templates/scenarios/general-manager.xlsx" download>General Manager</a>
        </span>
      </div>
      {errors.length > 0 && (
        <div role="alert" className="mt-3 rounded-2xl bg-accent-soft p-4 text-accent">
          <p className="font-semibold">Fix these in the sheet, then import again:</p>
          <ul className="mt-1 list-disc space-y-1 pl-5">{errors.map((e) => <li key={e}>{e}</li>)}</ul>
        </div>
      )}
    </div>
  )
}
