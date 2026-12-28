# @jobprep/code

Runs candidate code and marks it. Pure TypeScript: no database, no network.

## How it stays safe

- **JavaScript** runs in QuickJS compiled to WebAssembly. It has no files, network, clock, `process` or `require`. A fresh realm per check, so one check cannot change the next. Time is cut off with an interrupt, memory and stack are capped, console output is capped.
- **SQL** runs on in-memory SQLite (WebAssembly). Only one `SELECT` or `WITH` query is accepted. The database is read-only while the query runs.
- **Answers are compared outside the sandbox**, so the candidate's code can never see or change the expected values.
- **Hidden checks** carry their own data. For SQL each check adds its own rows, so a query that hard-codes the visible answer fails.
- **`runInWorker`** runs each submission in its own worker thread and stops the thread if it hangs (SQLite cannot be interrupted). At most 2 run at once; 20 can wait; more are refused.
- **`publicView`** is the only thing that should be sent to a candidate: no hidden checks, no reference answer.

## Limits for now

- JavaScript functions only, no async, inputs and outputs are plain JSON.
- No browser or DOM tasks yet (frontend UI tasks need a separate step).
- No Python yet.
- Runs in the API process's worker threads. If submissions grow, move `runInWorker` to its own service.

## Problem format

See `src/problem.ts`. A JavaScript problem lists `entry` (the function name) and `tests` with `args`, `expected`, `hidden`, `weight`. A SQL problem lists `setup`, a `solution`, and `tests` with `extra` rows.
