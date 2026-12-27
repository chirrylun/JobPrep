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

/** Currencies a one-off plan can be paid in. */
export const CurrencySchema = z.enum(['NGN', 'USD', 'GBP'])
export type Currency = z.infer<typeof CurrencySchema>
export const CURRENCIES: Currency[] = ['NGN', 'USD', 'GBP']

/** Limits the database enforces (see the recruiter_tiers migration). Keep these in step with it. */
export const PRO_TEST_LIMIT = 10
export const PRO_CV_OPENS = 25

export type PlanInfo = {
  /** Name of the paid plan */
  name: string
  /** US dollars, as decimal strings */
  usd: Record<Interval, string>
  /**
   * Naira prices for 1, 3 and 12 months. Naira checkouts are priced from these numbers directly, so this is the
   * only place a naira price lives (nothing to keep in step on the Bachs side unless you set a product id).
   * Recruiter Pro: N60,000 a month; 3 and 12 months are about 11% and 25% off (Business is double).
   * Seeker: N10,000 a month. Dollar and pound prices are the naira price at roughly N1,500 to the dollar
   * and N2,000 to the pound, rounded. Recheck them now and then, the naira moves.
   */
  ngn: Record<PrepaidMonths, number>
  /** One-off prices in dollars and pounds for 1, 3 and 12 months. Priced here, like naira. */
  usdOnce: Record<PrepaidMonths, number>
  gbpOnce: Record<PrepaidMonths, number>
  free: string[]
  paid: string[]
}

export const PLANS: Record<BillingRole, PlanInfo> = {
  seeker: {
    name: 'Plus',
    usd: { month: '7.00', year: '63.00' },
    ngn: { 1: 10_000, 3: 26_500, 12: 90_000 },
    usdOnce: { 1: 7, 3: 19, 12: 63 },
    gbpOnce: { 1: 5, 3: 13, 12: 45 },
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
  // Recruiter Pro. Business (the tier above) is listed in BUSINESS_PLAN and is not on sale yet.
  recruiter: {
    name: 'Pro',
    usd: { month: '40.00', year: '360.00' },
    ngn: { 1: 60_000, 3: 160_000, 12: 540_000 },
    usdOnce: { 1: 40, 3: 108, 12: 360 },
    gbpOnce: { 1: 30, 3: 80, 12: 270 },
    free: [
      '3 tests, with the first 5 results of each from your own link',
      'Full scores, ranking and contact for the people who take it',
      'The first 5 applicants on each job in full; later ones show their fit only',
      'The best 6 matches in each Discover search, with a short preview',
    ],
    paid: [
      `Up to ${PRO_TEST_LIMIT} live tests`,
      'Every result on every test, and every applicant on every job',
      'The whole Discover list, not just the best 6',
      'Strongest and weakest topics for every candidate',
      `Full CVs, work history and projects in Discover, up to ${PRO_CV_OPENS} a month`,
      'Email support',
      'Compare up to 3 candidates side by side (coming soon)',
      'Shortlists with notes, and CSV export (coming soon)',
    ],
  },
}

/** Recruiter tiers. Only Pro can be bought today. */
export const RecruiterTierSchema = z.enum(['pro', 'business'])
export type RecruiterTier = z.infer<typeof RecruiterTierSchema>

/** The tier above Pro. Shown as "coming soon": nobody can buy it yet, so the API refuses it too. */
export const BUSINESS_PLAN = {
  name: 'Business',
  comingSoon: true,
  usd: { month: '80.00', year: '720.00' },
  ngn: { 1: 120_000, 3: 320_000, 12: 1_080_000 } as Record<PrepaidMonths, number>,
  usdOnce: { 1: 80, 3: 215, 12: 720 } as Record<PrepaidMonths, number>,
  gbpOnce: { 1: 60, 3: 160, 12: 540 } as Record<PrepaidMonths, number>,
  paid: [
    'Everything in Pro',
    'Unlimited live tests',
    'Unlimited full CVs in Discover',
    'Compare as many candidates as you like (coming soon)',
    'Team seats for your hiring team (coming soon)',
    'Priority support and an onboarding call',
  ],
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

export const formatGbp = (n: number) => `£${n.toLocaleString('en-GB', { minimumFractionDigits: n % 1 ? 2 : 0 })}`

/** The price of a one-off plan in a currency, as a number. */
export function prepaidPrice(role: BillingRole, currency: Currency, months: PrepaidMonths): number {
  const p = PLANS[role]
  return currency === 'NGN' ? p.ngn[months] : currency === 'USD' ? p.usdOnce[months] : p.gbpOnce[months]
}

export function formatPrice(currency: Currency, n: number): string {
  return currency === 'NGN' ? formatNgn(n) : currency === 'USD' ? formatUsd(String(n)) : formatGbp(n)
}
