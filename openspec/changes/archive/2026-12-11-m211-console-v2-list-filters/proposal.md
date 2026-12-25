# m211: Console v2: list filters

## Why
Step 6 of the m206 plan, its filters part: the chat, project and thread lists must filter like the approved prototype.
Until now the chat list had one Archive toggle (archived chats mixed in), projects had no filter, pin or archive, and
the threads column showed every thread.

## What changes
- CON-165 (added): the chat list's segments All / Active / Pinned / Archived under Search (in place of the Archive
  toggle); the Projects list's All / Pinned / Archived with Pin in the row, the labels Pinned, All projects and Archived
  projects, Restore in an archived row and Archive on the project's card in ⚙︎ Settings → Projects; the threads column
  and the phone's threads page get All / Active (count) / Waiting.
- A project keeps `pinned` and `archived` in the console's settings (`POST /api/settings {projects}`); archived only hides
  it from the list: its folders, chats and memory stay.

## Kept as shipped
Select mode and its bulk actions (now on the chats the filter shows), the app filter beside Search, sections of the All
view. The rest of the project settings of the prototype (identity, instructions, defaults, sources) and Language / QR
move to m213 and m212. `docs/UI.md`, `ui/*` are not changed.
