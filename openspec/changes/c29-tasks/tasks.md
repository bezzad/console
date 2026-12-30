# Tasks

One branch `feat/console-tasks` and one pull request for all phases. The contract is in `design.md`; a phase that must change it changes it there first.

## 1. Phase A: contract and red tests

- [x] 1.1 Rules CON-574 to CON-595, CON-154 and CON-381 (`specs/console/spec.md`) and the contract (`design.md`).
- [x] 1.2 Red tests: `tests/console/tasks_test.py`, `tests/browser/consoleTasks.spec.ts`, and CON-154 in `tests/browser/console.spec.ts`.
- [ ] 1.3 The red run of CI is written in `design.md`, "Test evidence".

## 2. Phase B: the tasks on the server

- [ ] 2.1 Store, limits, entries, files, project, `rev` (CON-575 to CON-579, CON-381).
- [ ] 2.2 Rewrite (CON-580, CON-581).
- [ ] 2.3 Archive and remove, access, audit, settings (CON-591, CON-594).

## 3. Phase C: runs

- [ ] 3.1 Run, press, queue, withdraw, dispatch once (CON-582 to CON-585).
- [ ] 3.2 Lock, states, real end, failure, restart, result (CON-586 to CON-590).

## 4. Phase D: the page

- [ ] 4.1 Navigation, list, task page, composer, dictation, run sheet (CON-154, CON-574, CON-592, CON-593, CON-595).
- [ ] 4.2 Examples in `gallery.js`, one line in the alignment test, `docs/UI.md`, `docs/CONSOLE-UI.md`, `docs/CONSOLE.md`, `src/Console/README.md`.

## Workflow follow-up

- All green, review of the whole diff and the pictures of `ui-test`, merge, check the release, archive in a second pull request.
