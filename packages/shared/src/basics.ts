import { z } from 'zod'

export const TrackSchema = z.enum(['frontend', 'backend'])
export const LevelSchema = z.enum(['entry', 'junior', 'mid', 'senior', 'lead'])

export type Track = z.infer<typeof TrackSchema>
export type Level = z.infer<typeof LevelSchema>
