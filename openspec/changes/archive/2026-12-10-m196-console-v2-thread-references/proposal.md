# m196: Console v2: thread references under each message, and the thread's header

## Why
Step 3 of the Console v2 plan (owner-approved 2026-12-10; the plan, audit and decisions are in `design.md` and
`tasks.md` here, carried on from m195, which built the parent's orchestration engine). The main chat shows each thread
as one card at the end of the chat, not tied to the message that handed it the task; inside a thread the header still
shows the threads button. The approved design puts a small reference card under each message, with the frozen curved
arrow, and a compact thread header.

## What changes
- CON-148 (new): a reference card under each message that hands a task, and under each result message; the kind read
  from the transcript (the markers stay in it; the live answer carries the titles). The frozen arrow artwork: viewBox
  64×40, stroke 1.7, round caps, mirrored in LTR; new thread `M58 3 C55 19 27 14 12 33` + `M11 24.6 L12 33 L20.5 32`
  (brand, bow down); earlier thread `M58 35 C54 17 27 24 12 5` + `M50.8 30.4 L58 35 L62.6 27.8` (muted, bow up).
- CON-149 (new): the thread's header: back, title, one state badge; no threads button.
- CON-123, CON-124: changed to match.

## Kept as shipped
Colours are the production tokens (green brand), not the prototype's violet. Everything in `design.md`'s "Kept as
is" row.
