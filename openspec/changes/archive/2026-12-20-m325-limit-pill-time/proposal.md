# m325: A limited pill shows its reset hour

## Why
When an account hits its usage limit, its usage pill shows only a red clock (CON-330). The reset hour is only in the
tooltip, so the owner sees a clock and no time.

## What changes
- CON-336 (new): a limited pill shows the reset hour beside its clock ("14:30", page digits; with the weekday when it is
  more than 20 hours away). With no known reset it shows the clock alone. The tooltip and name stay as CON-330.

## Impact
Console web only (`chat.js`, `app.css`, `gallery.js`), `docs/CONSOLE-UI.md`, one browser test. No new setting.
