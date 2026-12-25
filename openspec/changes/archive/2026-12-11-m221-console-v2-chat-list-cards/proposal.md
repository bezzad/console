# m221: Console v2: chat list cards

## Why
Difference 6 of the final audit (`console-v2/m213/audit.md`): the approved prototype's chat cards show the title, the last
message, small chips (state, model, project), then "account · time", with Pin and Archive small at the bottom end. The app's
cards had big buttons at the top end, an outlined time badge, the account as a chip and the project at the far end.

## What changes
- CON-175 (added): the card is title, one line with the chat's last prompt, state, model chips with the project as a chip, and
  a last line "account · time". Pin, Threads and Archive are small quiet icon buttons at the bottom end of the card.

## Not changed
Sections (Pinned, Waiting, Active, per app, Outside the folders), folding, select mode, filters, PR badges, what each button
does, and which chats are listed. The prototype's single "General conversations" label is not copied: the sections carry
the waiting-first order and the folders the owner cannot open.

## New settings
None.
