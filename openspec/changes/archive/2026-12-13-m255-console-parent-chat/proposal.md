# m255: the parent chat as the approved prototype, and a main session that is always there

## Why
m235 lines C1 to C10 (the project's parent chat) still differed from the approved prototype. The owner (2026-12-13)
also saw the main session's header show "1" on a threads button while the chip above the box said "12 threads": the
button counted only the threads at work, the chip all of them. A project's main session is never ended or archived,
so its ⋯ menu does not belong there.

## What changes
- CON-215 (new): parent title and "Main chat · Persistent"; the model menu "Engine & model"; a thread's result is
  its card alone; cumulative tokens (and cost when known) in the context panel; no
  language badge on the microphone.
- CON-216 (new): the main session's header has no threads button and no ⋯ (the gear stays, as the prototype); the chip
  above the box is the one count of all threads, shows while any thread exists, and brings back the desktop column.
- CON-124, CON-149, CON-162, CON-163 (modified): the chip replaces the header's threads button.

## Not changing
- The account stays in the header's rings (m246): m235 C4 "Conversation settings" is replaced by that owner decision.
- The model chip shows Claude's real model only after its first answer (CON-133): no backend knows it before.
- Other chats keep their ⋯ menu; the project row's "N active threads" stays a count of active threads only.

Note (rebase on m253): the header line uses the owner's word «گفت‌وگوی اصلی» / "Main chat", not "Parent session"
(CON-220), and there is no Reply or Copy under an answer (CON-221).
