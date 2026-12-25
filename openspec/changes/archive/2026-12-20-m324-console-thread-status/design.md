# Design

## Context

The scheduler reserves a task before launch and keeps it across a question or quota pause. The old queue prints that reservation as running. Only Claude marks a rejected turn as limited. Recovery and several failure paths only change the card.

## Goals / Non-Goals

Use one state for the parent and the page. Keep the existing scheduling, account selection, dependency and retry rules.

## Decisions

- Project the reservation through the current turn and its engine process. Keep the stored queue compatible with CON-228.
- Report transitions through the existing chat. Send a safe cause, keep real replies separate and use the worker's own quota window. Reuse the Codex quota reader for the affected account only.
- Track output in memory. Check on the existing configurable `resume_tick` (60 seconds by default). New setting `thread_idle` defaults to 900 seconds without output, with 0 disabling the warning. No additional timer or polling by the browser.
- Reuse the thread card, status words, task marks and reference buttons in both languages.

## Risks / Trade-offs

A long command may be quiet. The message asks the parent to check and leaves the work alone. A parent at its own limit can read the updated queue on resume.
