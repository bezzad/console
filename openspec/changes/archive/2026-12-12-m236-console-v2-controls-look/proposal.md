## Why
The owner saw the console's buttons with their words stuck to the top, a desktop menu without labels or the active
mark on the wall side, and a logo that did not turn into Dalan's gate like the approved prototype (m235 lines A1 to A10).
The console's own buttons still followed the site's outline buttons (40px, 15px, weight 400) and its text was 15px.

## What Changes
- Console buttons as in the prototype: filled `--surface-2`, a soft `--line` border, 38px, 14px, weight 550, words in
  the middle; small buttons 32px, 13px; primary stays the brand colour.
- Fields: `--bg`, soft border, 10px corners, no vertical padding, so their words sit in the middle.
- Base text 16px.
- Desktop dock: 84px, labels always shown (the phone's icons-only setting stays on the phone), the active item with a
  3px brand bar on the wall side (left in English, right in Persian), plain folder, chat, terminal and cog icons.
- The brand mark turns over to Dalan's green gate on hover (with a mouse) or keyboard focus; still with reduced motion.
- Top bar: no extra engine label, usage button 44px.
- A project's main session and its threads light the Projects tab.

## Impact
- `agent/Dalan.Agent/Console/web/` (index.html, app.js, app.css, console-controls.css, console-tokens.css).
- Tests: CON-189 in `tests/client-e2e/alignment.spec.ts`; CON-154 now expects Projects lit inside a project.
- Exception: buttons and fields use the prototype's soft `--line` border, as the owner approved the prototype's look.
