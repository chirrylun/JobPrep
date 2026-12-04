import type { Blueprint, Level, Section, Slot, Status, TestMode, Track } from '../../../../packages/shared/src/index'

export type TemplateDraft = {
  name: string; description: string; mode: TestMode; track: Track; level: Level
  duration: string; passMark: number; status: Status; blueprint: Blueprint
}

export const blankSlot = (): Slot => ({ kind: 'mcq', count: 3 })
export const blankSection = (): Section => ({ title: '', scenario: '', slots: [blankSlot()] })
export const emptyTemplate = (): TemplateDraft => ({
  name: '', description: '', mode: 'practice', track: 'frontend', level: 'mid',
  duration: '', passMark: 60, status: 'draft', blueprint: { sections: [blankSection()] },
})
