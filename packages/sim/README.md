# @jobprep/sim

A scenario-driven simulation engine for screening. Pure TypeScript: no database, no network.
A role is a scenario file (plain data). The engine knows nothing about sales, days or customers.

- **things**: what the candidate deals with (customers, tickets, deliveries, invoices), each with a few numbers.
- **world**: shared numbers (cash, sold, complaints).
- **actions**: the buttons, with effects. `applies: 'thing'` needs a target, `'world'` does not.
- **events**: things that happen at a set turn or by chance. **rules**: passive change after every decision.
- **turns**: how many decisions there are; an optional `stage` groups them ("Day 2 of 3").
- **scoring**: outcomes (results), behaviours (judged on the state before each decision) mapped to skills, bands.

Effects and conditions use a small fixed vocabulary (see `src/schema.ts`). A scenario cannot contain code.
`validateScenario` checks every name and reference. `checkScenario` plays random, greedy, careful and one-trick bots;
`calibrate` suggests the floor/ceiling ranges so a given score means the same thing every time.

Server rules: the browser sends only `{ seq, actionId, thingId }`. State is kept server-side, every decision is
appended to `sim_events`, and the score is rebuilt with `scoreAttempt(scenario, seed, log)`.
`view()` is the only thing sent to the browser and leaves out hidden stats, upcoming events and scoring.

`pnpm --filter @jobprep/sim test`
