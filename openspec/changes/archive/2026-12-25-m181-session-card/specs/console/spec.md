## ADDED Requirements

### Requirement: CON-107 A session card's rows
A session card SHALL show, each on its own row: the title on one line, cut with an ellipsis, its full text in a
tooltip; then one state and, apart from it, an outlined time badge with a clock; then badges for the provider, the model
that really ran and the account of that session. An idle session SHALL have no state. A value not known for that
session SHALL be left out, never taken from a default. The short id SHALL NOT show.

#### Scenario: State order
- **GIVEN** a session that is waiting for an answer and is also archived
- **THEN** its state is "waiting"; the order is waiting, usage limit, outside the allowed folders, working, archived

#### Scenario: Local model
- **GIVEN** a session that ran a local Ollama model
- **THEN** its account badge says "Local"; no other session shows "Local"

#### Scenario: Codex session
- **GIVEN** an archived Codex session that ran `gpt-5` on the Codex account `mofid-team`
- **WHEN** the owner opens the Sessions page with archived ones shown
- **THEN** its card shows the state "Archived", a time badge, and the badges `Codex`, `gpt-5`, `mofid-team`

#### Scenario: Unknown account
- **GIVEN** a session with no account of its own and a default account `pc`
- **THEN** its card shows no account badge

### Requirement: CON-108 A pull request badge shows its result in a tooltip
A pull request badge SHALL show only `PR` and its number with a line icon per state. Its icon and its 1 px border
SHALL use the same token: `--ok` passed, `--danger` failed, `--warn` running. The result SHALL be in a tooltip shown
on hover, keyboard focus and tap, not as text on the badge. On a session card a press on the badge SHALL NOT open the
session.

#### Scenario: Chat bar
- **GIVEN** an open session with PR 392
- **THEN** the chat bar's `PR392` badge is a link to the pull request

#### Scenario: Failed checks
- **GIVEN** a session waiting for an answer with PR 353 failed and PR 392 passed
- **WHEN** the owner taps `PR353` on its card
- **THEN** a tooltip says the CI failed, the session does not open, and the badge's border and icon have the same colour

### Requirement: CON-109 The project signs the last row
A session card's project SHALL be a small signature at the far end of the card's last row (the pull request row, else
the AI badges row), never on a row of its own: its name, then its icon outermost (left in Persian, right in English).
At 320 px it SHALL stay on that row: the name is cut and the badges wrap inside their group.

#### Scenario: Persian
- **GIVEN** a session in the project `ایزی‌کالا` with two pull requests
- **WHEN** the Persian page is 320 px wide
- **THEN** the signature is on the pull request row, its icon at the card's left end

### Requirement: CON-110 A session card shows where the session was made
The console SHALL record each session it creates. A session created elsewhere after recording began SHALL have a thin
`--text` border; a Dalan session, or an older one of unknown origin, the normal `--line` border. The origin SHALL NOT be
guessed. The open session SHALL keep its `--brand` border, with a `--brand` ring outside the `--text` border when it was
made elsewhere. The origin alone SHALL NOT lock a card.

#### Scenario: Archived
- **GIVEN** an archived session
- **THEN** its card has the `--surface-2` background in both themes

#### Scenario: External
- **GIVEN** a session created by Claude Code outside Dalan after recording began
- **THEN** its card has the `--text` border and can be opened

### Requirement: CON-111 One action per card; delete only what is archived
A session card SHALL have one action at its top end: Archive, or on an archived card Delete, which asks first. No card or
bar SHALL offer Unarchive or Restore. In select mode, Archive SHALL take the picked sessions that are not archived and
Delete only the picked archived ones. The console SHALL refuse to delete a session that is not archived, one at a time or
many at once, so a stale page never deletes a session that came back to the list.

#### Scenario: Stale page
- **GIVEN** a page that still shows session A archived, while a message brought A back to the list
- **WHEN** the page asks to delete A
- **THEN** the console refuses with "not archived" and A stays

### Requirement: CON-112 A message brings an archived session back
An archived session SHALL open and be read while staying archived. It SHALL leave the archive, keeping its id and
history, only when the owner's own message to it is taken by the AI. Typing, a message that is refused or fails, and the
console's own messages (pull request news, a resume after an account switch) SHALL leave it archived.

#### Scenario: Own message
- **GIVEN** an archived session open in the console
- **WHEN** the console's pull request news reaches it, then the owner sends "go on" and it is taken
- **THEN** it stays archived after the news, and after the owner's message it is in the normal list, the same id

## MODIFIED Requirements

### Requirement: CON-72 A coloured icon for each project
Each project SHALL have an icon and a colour from the console's fixed lists. The owner SHALL pick them in ⚙︎ Settings (a press on the project's icon opens a picker) or with `dalan console projects icon NAME ICON [COLOR]`; a name outside the lists SHALL be refused. A project with no pick SHALL show the folder icon in a colour taken from its name. The icon SHALL come before the name wherever it is shown, except on a session card, where it is outermost (CON-109).

#### Scenario: Picking an icon
- **GIVEN** the project `Dalan` with no icon
- **WHEN** the owner presses its icon in ⚙︎ Settings, picks the monitor and green, and saves
- **THEN** the chips, the + menu, the chat bar's badge and the memory chips of `Dalan` show a green monitor before its name, and its session cards show it outermost after the name

#### Scenario: From the command line
- **WHEN** the owner runs `dalan console projects icon Dalan bot violet`
- **THEN** the page shows a violet bot beside `Dalan`; `projects icon Dalan ghost` is refused and changes nothing

#### Scenario: No pick
- **GIVEN** two projects with no icon
- **THEN** each shows the folder icon, each in the colour its name gives, the same after a reload

### Requirement: CON-36 Select sessions
Every session card on the Sessions page SHALL have a checkbox in select mode (CON-39). While one or more are selected, a bar at the top SHALL show how many, a "Select all" for the sessions shown, Archive, Delete and Cancel. Archive SHALL take the selected sessions that are not archived; Delete SHALL take only the selected archived sessions (CON-111) and SHALL ask once for all of them.

#### Scenario: Select all and delete
- **WHEN** the owner ticks "Select all" and presses Delete and confirms once
- **THEN** every archived session that was shown is deleted, the others stay, and the list shows the result

### Requirement: CON-37 Many sessions in one call
The console SHALL archive, unarchive or delete many sessions in one call. Archive and unarchive SHALL write the sealed store once. A session that can not be changed (outside the allowed folders, not archived for a delete, open in the console, busy on the PC) SHALL be named with its reason while the others are done. Each session SHALL be audited (CON-07).

#### Scenario: One fails
- **GIVEN** two archived sessions in a project and one outside the allowed folders
- **WHEN** the page deletes all three in one call
- **THEN** the two are gone and the answer names the third with its reason

### Requirement: CON-93 A badge per pull request
The chat bar (after the title) and the session's card SHALL show one badge per watched pull request: `PR` and its
number with a line icon (CON-108): the icon and the border `--warn` for `pending`, `--ok` for `success`, `--danger` for
`failure`, `--brand` for `merged`, `--muted` otherwise. Its tooltip SHALL give the state (in the chat bar also the title
and the failed checks). A merged or closed one SHALL leave after `pr_watch_keep` seconds.

#### Scenario: CI passes
- **GIVEN** a watched pull request 7 in state `pending`
- **WHEN** all its checks pass
- **THEN** its badge `PR7` gets the passed icon and an `--ok` border

#### Scenario: Open it
- **WHEN** the owner taps the badge in the chat bar
- **THEN** the pull request opens in a new tab (an `a.button`, CON-48)

#### Scenario: The Sessions page
- **GIVEN** a session with a watched pull request that is not merged or closed
- **THEN** it is listed under "Active"
