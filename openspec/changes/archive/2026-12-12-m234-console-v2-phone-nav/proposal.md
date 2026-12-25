## Why
The approved Console v2 design shows the phone's bottom navigation as a floating rounded pill; the console still had a flat full-width bar.

## What Changes
- Phone bottom navigation becomes a floating pill: centred, at most 380px wide, rounded, a soft line and shadow, see-through with a blur, a gap under it; the picked tab on `--brand-soft`.
- It stays in the page flow, so it never covers the message box. The computer dock is unchanged.

## Impact
- `agent/Dalan.Agent/Console/web/app.css`, test CON-188.
