export const CURRENCIES = [
  { code: 'NGN', symbol: '₦', label: 'Naira (₦)' },
  { code: 'USD', symbol: '$', label: 'US dollar ($)' },
  { code: 'GBP', symbol: '£', label: 'Pound (£)' },
  { code: 'EUR', symbol: '€', label: 'Euro (€)' },
  { code: 'GHS', symbol: 'GH₵', label: 'Ghana cedi (GH₵)' },
  { code: 'KES', symbol: 'KSh ', label: 'Kenyan shilling (KSh)' },
  { code: 'ZAR', symbol: 'R', label: 'Rand (R)' },
] as const

const digits = (s: string) => s.replace(/[^\d]/g, '')

/** "300000" -> "300,000" while typing. */
export function groupDigits(s: string): string {
  const d = digits(s).replace(/^0+(?=\d)/, '')
  return d.replace(/\B(?=(\d{3})+(?!\d))/g, ',')
}

/** One display string stored in jobs.salary, e.g. "₦300,000 to ₦450,000". */
export function formatPay(code: string, min: string, max: string): string {
  const cur = CURRENCIES.find((c) => c.code === code)
  let a = groupDigits(min), b = groupDigits(max)
  if (a && b && Number(digits(a)) > Number(digits(b))) [a, b] = [b, a]
  if (!cur || (!a && !b)) return ''
  return a && b && a !== b ? `${cur.symbol}${a} to ${cur.symbol}${b}` : `${cur.symbol}${a || b}`
}
