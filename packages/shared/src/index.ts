import { z } from 'zod'

export const TrackSchema = z.enum(['frontend', 'backend'])
export const LevelSchema = z.enum(['entry', 'junior', 'mid', 'senior', 'lead'])

export type Track = z.infer<typeof TrackSchema>
export type Level = z.infer<typeof LevelSchema>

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
