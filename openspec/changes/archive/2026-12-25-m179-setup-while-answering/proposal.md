# m179: a setup picked while the chat answers is kept

## Why
Owner (2026-12-08, console 2.45.0): ⚙︎ Settings → Chat → Permissions → Full access showed "Saved.", then went back to
"Ask every time". The open session was answering, so the console refused the switch (CON-87) and sent the old setup
back; the refusal text showed only inside the chat.

## What changes
- CON-104: engine, model, effort or permissions picked while the chat answers are kept, shown, and used from the
  chat's next message. The answer running now is not cut. This replaces the refusal of CON-87 for these picks.

## Not changing
- No new setting.
