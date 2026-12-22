// Tiny scenarios used only by the tests, to prove the engine works for unrelated jobs.
// They are not product content.
import type { ScenarioInput } from '../src'

/** A toy "customers" job with a limited number of decisions. */
export const shop: ScenarioInput = {
  schemaVersion: 1,
  id: 'test_shop',
  version: 1,
  title: 'Test shop',
  brief: 'Serve your customers well.',
  length: { secondsPerDecision: 30, min: 4, max: 12, reference: 6, stages: { parts: 3, label: 'Day' } },
  stats: [
    { key: 'value', label: 'Order', scope: 'thing', format: 'money', visible: true },
    { key: 'warmth', label: 'Interest', scope: 'thing', format: 'number', visible: false },
    { key: 'owed', label: 'Owed', scope: 'thing', format: 'money', visible: true },
    { key: 'cash', label: 'Cash', scope: 'world', format: 'money', visible: true },
    { key: 'sold', label: 'Sold', scope: 'world', format: 'money', visible: false },
  ],
  world: { cash: 0, sold: 0 },
  things: [
    { id: 'a', name: 'Dealer A', tags: ['big'], stats: { value: { min: 4000000, max: 8000000, step: 100000 }, warmth: { min: 3, max: 6 }, owed: 0 } },
    { id: 'b', name: 'Workshop B', tags: ['small'], stats: { value: { min: 200000, max: 400000, step: 50000 }, warmth: { min: 7, max: 9 }, owed: 0 } },
    { id: 'c', name: 'Customer C', tags: ['small'], stats: { value: 0, warmth: 1, owed: { min: 500000, max: 900000, step: 50000 } } },
  ],
  actions: [
    {
      id: 'call', label: 'Call', applies: 'thing', when: { cmp: 'gt', a: { ref: 'self.value' }, b: 0 },
      effects: [
        { chance: { op: 'div', args: [{ ref: 'self.warmth' }, 10] }, then: [{ do: 'add', stat: 'sold', on: 'world', value: { ref: 'self.value' } }, { do: 'set', stat: 'value', value: 0 }, { say: 'You closed {self.name}.' }], else: [{ do: 'add', stat: 'warmth', value: 1, max: 10 }, { say: '{self.name} wants more time.' }] },
      ],
    },
    { id: 'chase', label: 'Chase payment', applies: 'thing', when: { cmp: 'gt', a: { ref: 'self.owed' }, b: 0 }, effects: [{ do: 'add', stat: 'cash', on: 'world', value: { ref: 'self.owed' } }, { do: 'set', stat: 'owed', value: 0 }, { say: 'You collected from {self.name}.' }] },
    { id: 'wait', label: 'Wait', applies: 'world', effects: [{ say: 'You waited.' }] },
  ],
  events: [{ id: 'surprise', during: { from: 0.3, to: 0.8 }, chance: 1, target: { tag: 'small' }, text: '{self.name} asks to order today.', effects: [{ do: 'add', stat: 'warmth', value: 3, max: 10 }] }],
  rules: [{ id: 'cool', when: { cmp: 'eq', a: { ref: 'self.chosen' }, b: 0 }, effects: [{ do: 'add', stat: 'warmth', value: -0.3, min: 0 }] }],
  scoring: {
    outcomeWeight: 0.6,
    outcomes: [
      { id: 'sales', label: 'Sales', value: { ref: 'world.sold' }, weight: 2, floor: 0, ceiling: 8000000 },
      { id: 'cash', label: 'Cash collected', value: { ref: 'world.cash' }, floor: 0, ceiling: 900000 },
    ],
    skills: [
      { id: 'collections', label: 'Collections', floor: 0, ceiling: 1 },
      { id: 'priorities', label: 'Prioritising', floor: 0, ceiling: 3 },
    ],
    behaviours: [
      { skill: 'collections', when: { all: [{ action: 'chase' }, { cmp: 'gt', a: { ref: 'self.owed' }, b: 0 }] }, points: 1 },
      { skill: 'priorities', when: { all: [{ action: 'call' }, { cmp: 'gt', a: { ref: 'self.value' }, b: 3000000 }] }, points: 1 },
    ],
  },
}

/** A toy support queue: same engine, different job, no money and no customers. */
export const tickets: ScenarioInput = {
  schemaVersion: 1,
  id: 'test_tickets',
  version: 1,
  title: 'Test queue',
  brief: 'Clear the queue.',
  length: { secondsPerDecision: 20, min: 3, max: 5, reference: 5 },
  stats: [
    { key: 'age', label: 'Waiting (hours)', scope: 'thing', format: 'number', visible: true },
    { key: 'angry', label: 'Mood', scope: 'thing', format: 'number', visible: false },
    { key: 'open', label: 'Open', scope: 'thing', format: 'number', visible: false },
    { key: 'solved', label: 'Solved', scope: 'world', format: 'number', visible: true },
    { key: 'late', label: 'Complaints', scope: 'world', format: 'number', visible: false },
  ],
  world: { solved: 0, late: 0 },
  things: [1, 2, 3, 4, 5].map((n) => ({ id: `t${n}`, name: `Ticket ${n}`, stats: { age: { min: 1, max: 30, step: 1 }, angry: { min: 0, max: 5 }, open: 1 } })),
  actions: [
    { id: 'reply', label: 'Reply', applies: 'thing', when: { cmp: 'eq', a: { ref: 'self.open' }, b: 1 }, effects: [{ do: 'set', stat: 'open', value: 0 }, { do: 'add', stat: 'solved', on: 'world', value: 1 }] },
    { id: 'escalate', label: 'Escalate', applies: 'thing', when: { cmp: 'eq', a: { ref: 'self.open' }, b: 1 }, effects: [{ chance: 0.5, then: [{ do: 'set', stat: 'open', value: 0 }, { do: 'add', stat: 'solved', on: 'world', value: 1 }] }] },
  ],
  rules: [{ id: 'age', when: { cmp: 'eq', a: { ref: 'self.open' }, b: 1 }, effects: [{ do: 'add', stat: 'age', value: 6 }] }],
  scoring: {
    outcomes: [{ id: 'cleared', label: 'Tickets solved', value: { ref: 'world.solved' }, floor: 0, ceiling: 5 }],
    skills: [{ id: 'oldest', label: 'Oldest first', floor: 0, ceiling: 4 }],
    behaviours: [
      { skill: 'oldest', when: { all: [{ action: 'reply' }, { cmp: 'gt', a: { ref: 'self.age' }, b: 15 }] }, points: 1 },
    ],
  },
}

/** A job where more time means more work done: used to check that scoring stretches with the length. */
export const counter: ScenarioInput = {
  schemaVersion: 1, id: 'test_counter', version: 1, title: 'Test counter', brief: 'Serve people.',
  length: { secondsPerDecision: 30, min: 4, max: 12, reference: 6 },
  stats: [{ key: 'line', label: 'Line', scope: 'thing', format: 'number', visible: true }, { key: 'served', label: 'Served', scope: 'world', format: 'number', visible: true }],
  world: { served: 0 },
  things: [{ id: 'desk', name: 'Desk', stats: { line: 1 } }],
  actions: [
    { id: 'serve', label: 'Serve', applies: 'thing', effects: [{ do: 'add', stat: 'served', on: 'world', value: 1 }] },
    { id: 'rest', label: 'Rest', applies: 'thing', effects: [] },
  ],
  scoring: { outcomes: [{ id: 'served', label: 'People served', value: { ref: 'world.served' }, floor: 0, ceiling: 6 }], skills: [], behaviours: [] },
}
