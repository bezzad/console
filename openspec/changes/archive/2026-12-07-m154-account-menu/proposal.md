# m154: one account menu; local models in it; the message box above the phone keyboard

## Why
Owner (2026-12-06), on a phone: the session's account menu does not list the local models, its "This PC" row takes room
from the others, and the menu is cut. The header's usage button opens Settings instead of the same menu. A long message
on an iPhone pushes the message box under the keyboard, so nothing can be typed.

## What changes
- CON-75: one account menu component in two places. The header's usage button opens it for the app's default (new
  sessions); the chip beside the session's state opens it for this chat only (CON-32). The rows: the Claude accounts with
  their usage (CON-69), then the local Ollama models that are on (CON-74). "This PC" is listed only while it is the one in
  use. A local model as the choice shows its name in place of the usage ring. The menu scrolls inside the screen.
- CON-49: the message box grows up to 25% of the visible height while the phone keyboard is open (40% otherwise), so it
  stays above the keyboard with photos attached.
- `docs/CONSOLE-UI.md`, `docs/CONSOLE.md`; e2e CON-75 and CON-49 in both languages and themes.

## Not changing
- No new setting, no server change. A pick inside a chat is still also the default of new sessions (CON-32).
