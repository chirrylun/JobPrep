# @jobprep/sim

A scenario-driven simulation engine for screening. Pure TypeScript: no database, no network.
A role is a scenario file (plain data). The engine knows nothing about sales, days or customers.

- **things**: what the candidate deals with (customers, tickets, deliveries, invoices), each with a few numbers.
- **world**: shared numbers (cash, sold, complaints).
- **actions**: the buttons, with effects. `applies: 'thing'` needs a target, `'world'` does not.
- **events**: things that happen inside a window of the run (`during`) or by chance. **rules**: passive change after every decision.
- **length**: seconds per decision, shortest / normal / longest run. The recruiter does not set the time. A part's decisions come from its normal run, and the test time is the sum of the parts included. Each part lists the skills it checks, so the recruiter's skill choice decides which parts are in the test. Optional `stages` group them ("Day 2 of 5"). If nothing is left to do, the run ends early.
- **scoring**: outcomes (results), behaviours (judged on the state before each decision) mapped to skills, bands.

Effects and conditions use a small fixed vocabulary (see `src/schema.ts`). A scenario cannot contain code.
`validateScenario` checks every name and reference. `checkScenario` plays random, greedy, careful and one-trick bots;
`calibrate` suggests the floor/ceiling ranges so a given score means the same thing every time.

Server rules: the browser sends only `{ seq, actionId, thingId }`. State is kept server-side, every decision is
appended to `sim_events`, and the score is rebuilt with `scoreAttempt(scenario, seed, log)`.
`view()` is the only thing sent to the browser and leaves out hidden stats, upcoming events and scoring.

`pnpm --filter @jobprep/sim test`

## Writing scenarios in a spreadsheet

`compileWorkbook(sheets)` turns a filled-in workbook (Scenario, Numbers, Items, Actions, Events, Rules, Results, Skills, Judged, optional Bands and Role)
into a scenario, in plain words ("trust + 2 max 10", "order > 0 and owed = 0"). Mistakes are reported by sheet and row.
The admin reads the .xlsx in the browser and the server still runs `validateScenario` before anything is saved.
Examples: `apps/web/public/templates/scenarios/` (Sales Lead, General Manager). Each has a "How to fill this in" sheet.
