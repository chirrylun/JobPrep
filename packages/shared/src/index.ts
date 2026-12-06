import { z } from 'zod'

export * from './basics'

/** The three kinds of people who start on the homepage. */
export const PathSchema = z.enum(['hire', 'prepare', 'seen'])
export type Path = z.infer<typeof PathSchema>

/** Everything the onboarding collects: step id -> one answer or a list of answers. */
export const OnboardingAnswersSchema = z.record(
  z.string(),
  z.union([z.string(), z.array(z.string())]),
)
export type OnboardingAnswers = z.infer<typeof OnboardingAnswersSchema>

/** One account can hold both roles. Each role has its own onboarding answers. */
export const RoleSchema = z.enum(['seeker', 'recruiter'])
export type Role = z.infer<typeof RoleSchema>

export * from './cv'
export * from './tests'
export * from './billing'
export * from './email'
