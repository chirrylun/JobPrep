import { z } from 'zod'

export const TrackSchema = z.enum(['frontend', 'backend', 'data-analyst'])
export const LevelSchema = z.enum(['entry', 'junior', 'mid', 'senior', 'lead'])

export type Track = z.infer<typeof TrackSchema>
export type Level = z.infer<typeof LevelSchema>

/** How each role is shown to people. The stored value is the key. */
export const TRACK_NAMES: Record<Track, string> = { frontend: 'Frontend', backend: 'Backend', 'data-analyst': 'Data analyst' }
export const trackName = (t: string) => TRACK_NAMES[t as Track] ?? t
