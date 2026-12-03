import { z } from 'zod'
import { LevelSchema, TrackSchema } from './basics'

/**
 * Test infrastructure. One question bank, one template format, used by the
 * admin, by recruiters and by people practising.
 */

export const QuestionKindSchema = z.enum(['mcq', 'code', 'written'])
export type QuestionKind = z.infer<typeof QuestionKindSchema>

export const StatusSchema = z.enum(['draft', 'published', 'archived'])
export type Status = z.infer<typeof StatusSchema>

export const TestModeSchema = z.enum(['practice', 'real'])
export type TestMode = z.infer<typeof TestModeSchema>

/* ---- Question bodies: what is inside question_bank.body ---- */

export const McqOptionSchema = z.object({
  id: z.string().min(1).max(20),
  text: z.string().trim().min(1, 'Every option needs text').max(300),
  correct: z.boolean(),
  /** Short reason shown after answering: why this option is right or wrong. */
  why: z.string().trim().max(400).default(''),
})
export type McqOption = z.infer<typeof McqOptionSchema>

export const McqBodySchema = z
  .object({
    options: z.array(McqOptionSchema).min(2, 'Add at least 2 options').max(6, 'Six options at most'),
    shuffle: z.boolean().default(true),
  })
  .refine((b) => b.options.some((o) => o.correct), { message: 'Mark at least one correct answer' })
export type McqBody = z.infer<typeof McqBodySchema>

export const CodeBodySchema = z.object({
  language: z.enum(['javascript', 'typescript', 'react']),
  /** "browser" runs on the candidate's device (practise). "server" needs a hosted runner (real tests). */
  runner: z.enum(['browser', 'server']).default('browser'),
  instructions: z.string().max(3000).default(''),
  starter: z.string().max(8000),
  tests: z
    .array(z.object({ name: z.string().trim().min(1).max(120), code: z.string().max(2000), hidden: z.boolean().default(false) }))
    .max(20),
})
export type CodeBody = z.infer<typeof CodeBodySchema>

export const WrittenBodySchema = z.object({
  /** What a strong answer covers. This is the marking guide. */
  keyPoints: z.array(z.object({ point: z.string().trim().min(1).max(300), weight: z.number().int().min(1).max(5).default(1) })).min(1).max(10),
  redFlags: z.array(z.string().trim().min(1).max(300)).max(6).default([]),
  modelAnswer: z.string().max(3000).default(''),
})
export type WrittenBody = z.infer<typeof WrittenBodySchema>

/* ---- A question as the admin writes it ---- */

const questionBase = {
  track: TrackSchema,
  level: LevelSchema,
  difficulty: z.number().int().min(1).max(3),
  topics: z.array(z.string().trim().min(1).max(40)).max(8),
  /** The realistic situation the question is set in. */
  scenario: z.string().trim().max(1500),
  prompt: z.string().trim().min(1, 'Write the question').max(2000),
  /** Shown after answering in practise tests. */
  explanation: z.string().trim().max(2000),
  status: StatusSchema,
}

export const QuestionInputSchema = z.discriminatedUnion('kind', [
  z.object({ ...questionBase, kind: z.literal('mcq'), body: McqBodySchema }),
  z.object({ ...questionBase, kind: z.literal('code'), body: CodeBodySchema }),
  z.object({ ...questionBase, kind: z.literal('written'), body: WrittenBodySchema }),
])
export type QuestionInput = z.infer<typeof QuestionInputSchema>

/* ---- Templates: the recipe a test is generated from ---- */

export const SlotSchema = z.object({
  kind: QuestionKindSchema,
  count: z.number().int().min(1).max(20),
  difficulty: z.number().int().min(1).max(3).optional(),
  topics: z.array(z.string().trim().min(1).max(40)).max(8).optional(),
  points: z.number().int().min(1).max(100).optional(),
})
export type Slot = z.infer<typeof SlotSchema>

export const SectionSchema = z.object({
  title: z.string().trim().min(1, 'Give every section a title').max(100),
  /** The realistic situation this section is set in. */
  scenario: z.string().trim().max(1500),
  slots: z.array(SlotSchema).min(1, 'Add at least one slot to every section').max(6),
})
export type Section = z.infer<typeof SectionSchema>

export const BlueprintSchema = z.object({ sections: z.array(SectionSchema).min(1, 'Add at least one section').max(8) })
export type Blueprint = z.infer<typeof BlueprintSchema>

export const TemplateInputSchema = z.object({
  name: z.string().trim().min(1, 'Give the template a name').max(100),
  description: z.string().trim().max(500),
  mode: TestModeSchema,
  track: TrackSchema,
  level: LevelSchema,
  durationMinutes: z.number().int().min(5).max(240).nullable(),
  passMark: z.number().int().min(0).max(100),
  blueprint: BlueprintSchema,
  status: StatusSchema,
})
export type TemplateInput = z.infer<typeof TemplateInputSchema>

/** Slots a generated test could not fill because the bank had too few matching questions. */
export const ShortfallSchema = z.object({ section: z.number(), kind: QuestionKindSchema, wanted: z.number(), found: z.number() })
export type Shortfall = z.infer<typeof ShortfallSchema>
