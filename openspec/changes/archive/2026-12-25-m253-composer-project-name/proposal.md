# m253: The message box names the project, and Copy is only on code

## Why
The owner (2026-12-13, phone screenshots of v2.109.0): a project's main chat said "Message the parent session…", but
"parent session" is our own word, not the owner's. And a round Copy button sat under every answer, just above the
"Chat compacted" line, which looked like a copy of the compact note; the approved prototype has Copy only on code.

## What changes
- CON-220: a project's main chat says "Message to Dalan project…" («پیام به پروژه‌ی Dalan…»), with the project's real
  name. No user-facing text says "parent session" any more; it is the project's main chat («گفت‌وگوی اصلی پروژه»):
  the thread permissions note, Main chat defaults, the threads switch note, the new project toast, the Models line.
- CON-221: Copy only on a code block, in its head, as the prototype; no Copy under an answer. The compact line uses
  the prototype's line database icon in place of the 🗜 clamp glyph, and has no button.
- CON-186 loses "Copy under each answer"; CON-181, CON-121 and CON-183 use the new words.

The prototype still says "Message the parent session…"; the owner's request overrides it.
