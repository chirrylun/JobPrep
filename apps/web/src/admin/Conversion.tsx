import { useQuery } from '@tanstack/react-query'
import { Card } from '../app/Card'
import { CONVERSION_KEY, fetchConversion } from '../lib/admin'
import { Stat } from './ui'

const pct = (n: number) => `${n % 1 === 0 ? n : n.toFixed(1)}%`

/** How guests become accounts, and how accounts become paying. */
export default function Conversion() {
  const { data: c } = useQuery({ queryKey: CONVERSION_KEY, queryFn: fetchConversion, refetchInterval: 60_000 })
  if (!c) return null
  return (
    <Card title="Conversion">
      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <Stat label="Guests to accounts" value={pct(c.guest_rate)} hint={`${c.converted} of ${c.guests} guests signed up`} />
        <Stat label="Guests now on free" value={c.converted_free} hint="signed up, not paying" />
        <Stat label="Guests now paying" value={c.converted_paid} hint={`${pct(c.guest_to_paid)} of all guests`} />
        <Stat label="Free to paid" value={pct(c.free_to_paid)} hint={`${c.paid} paying of ${c.accounts} accounts`} />
      </div>
    </Card>
  )
}
