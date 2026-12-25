## Context

A Claude account and a Codex account are each one record in the sealed store, with a display name and a note. A new sign-in writes the record again.

## Decisions

- The record keeps the typed date (`plan_end`, `YYYY-MM-DD` or empty) and `plan_repeat` (empty, `month`, `year`). The next date is worked out when the card is drawn and never saved, so 31 January gives 28 February and then 31 March, not 28 March.
- Days are whole calendar days on the device that shows the page. The page works them out: a phone in another time zone than the PC sees its own day.
- The server checks the date and the repeat before it writes anything. A field that is missing from the request stays as it is, like the display name and the note. No date means no repeat.
- A date from a repeat is called the next end by the repeat. The console does not know whether the plan was renewed and never says so.
- The browser's date field is Gregorian, so in Persian the Solar Hijri date is written under it.

## Risks / Trade-offs

- A typed date can be wrong or old. The card says "Entered by you".
- The usage refresh draws the page again every 20 seconds and would close an open date picker, so it waits while the owner is in a field of these forms.
- Only the AI accounts page warns: no push and no notice in a chat.
