import { z } from 'zod'

/** Plans and prices. One place, so the page, the API and the database notes agree. */

export const TRIAL_DAYS = 14

export const BillingRoleSchema = z.enum(['seeker', 'recruiter'])
export type BillingRole = z.infer<typeof BillingRoleSchema>

export const IntervalSchema = z.enum(['month', 'year'])
export type Interval = z.infer<typeof IntervalSchema>

/** Naira plans are paid up front for this many months and do not renew by themselves. */
export const PrepaidMonthsSchema = z.union([z.literal(1), z.literal(3), z.literal(12)])
export type PrepaidMonths = z.infer<typeof PrepaidMonthsSchema>
export const PREPAID_MONTHS: PrepaidMonths[] = [1, 3, 12]

export type PlanInfo = {
  /** Name of the paid plan */
  name: string
  /** US dollars, as decimal strings */
  usd: Record<Interval, string>
  /**
   * Naira prices for 1, 3 and 12 months.
   * PLACEHOLDERS, worked out at roughly 1,500 naira to the dollar. Set the real prices here AND as the NGN price
   * on the matching Bachs products, so the page and the checkout always show the same amount.
   */
  ngn: Record<PrepaidMonths, number>
  free: string[]
  paid: string[]
}

export const PLANS: Record<BillingRole, PlanInfo> = {
  seeker: {
    name: 'Plus',
    usd: { month: '7.00', year: '59.00' },
    ngn: { 1: 10_500, 3: 28_000, 12: 88_000 },
    free: [
      'Your starting test, score and top 3 things to fix',
      'Your profile, CV scan and visibility to recruiters',
      'Reply to recruiters',
      'A few practice questions a day',
    ],
    paid: [
      'Unlimited practice questions and tests',
      'Retakes with fresh questions',
      'Explanations on every answer',
      'Full progress and a plan for your weak topics',
      'See who viewed your profile',
    ],
  },
  recruiter: {
    name: 'Pro',
    usd: { month: '20.00', year: '180.00' },
    ngn: { 1: 30_000, 3: 80_000, 12: 270_000 },
    free: [
      '1 test, with the first 5 results from your own link',
      'Full scores, ranking and contact for the people who take it',
      'A short preview of candidates in Discover',
    ],
    paid: [
      'Unlimited tests and candidates',
      'Full CV, work history and projects in Discover',
      'Compare candidates side by side',
      'Shortlists with notes, and export',
    ],
  },
}

/** How much cheaper the yearly price is than twelve months, as a whole percent. */
export function yearlySavingPercent(role: BillingRole): number {
  const p = PLANS[role].usd
  return Math.round((1 - Number(p.year) / (Number(p.month) * 12)) * 100)
}

/** How much cheaper a longer naira plan is than paying month by month, as a whole percent. */
export function prepaidSavingPercent(role: BillingRole, months: PrepaidMonths): number {
  const n = PLANS[role].ngn
  return Math.round((1 - n[months] / (n[1] * months)) * 100)
}

export const formatUsd = (v: string) => `$${Number(v).toLocaleString('en-US', { minimumFractionDigits: Number(v) % 1 ? 2 : 0 })}`
export const formatNgn = (n: number) => `₦${n.toLocaleString('en-NG')}`
