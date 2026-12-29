import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mergeParts, scoreCodeSkills } from '../src/index'

const problems = [{ skills: ['writing_apis'] }, { skills: ['writing_apis'] }, { skills: ['sql_queries'] }]

test('a skill is the average of the problems that check it', () => {
  const r = scoreCodeSkills(problems, [100, 50, 20], ['writing_apis', 'sql_queries'], { writing_apis: 'Writing APIs' })
  assert.deepEqual(r.skills, [{ id: 'writing_apis', label: 'Writing APIs', score: 75 }, { id: 'sql_queries', label: 'sql_queries', score: 20 }])
  assert.equal(r.overall, 48)
})

test('only the skills the recruiter picked count, and a problem never reached scores 0', () => {
  const r = scoreCodeSkills(problems, [100], ['writing_apis', 'sql_queries'], {}, ['writing_apis'])
  assert.deepEqual(r.skills.map((s) => [s.id, s.score]), [['writing_apis', 50]]) // problem 2 was never reached
  assert.equal(r.overall, 50)
})

test('a skill no problem names takes the whole part average', () => {
  const r = scoreCodeSkills([{ skills: [] }, { skills: [] }], [80, 40], ['debugging'], {})
  assert.equal(r.skills[0].score, 60)
})

test('parts are joined by weight and a shared skill is one line', () => {
  const bands = [{ min: 75, label: 'Strong' }, { min: 55, label: 'Consider' }, { min: 0, label: 'Reserve' }]
  const m = mergeParts([
    { weight: 10, overall: 80, skills: [{ id: 'judgment', label: 'Judgment', score: 80 }] },
    { weight: 30, overall: 40, skills: [{ id: 'writing_apis', label: 'Writing APIs', score: 40 }, { id: 'judgment', label: 'Judgment', score: 60 }] },
  ], bands)
  assert.equal(m.overall, 50); assert.equal(m.band, 'Reserve')
  assert.equal(m.skills.find((s) => s.id === 'judgment')?.score, 65)
  assert.equal(m.skills.length, 2)
})
