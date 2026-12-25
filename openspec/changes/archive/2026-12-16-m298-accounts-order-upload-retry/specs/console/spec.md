## ADDED Requirements

### Requirement: CON-302 No "This PC" in the page
The page SHALL never show the machine's own sign-in (`pc`, Claude's or Codex's) as an account: no card in AI accounts, no
row in an account menu, no "This PC" label or note. Every account is reached from the console itself. Where a chat or a
session still runs on it (no other account yet), its name SHALL be its engine ("Claude", "Codex"). A local model's line
SHALL say "No usage limit". The console itself keeps `pc` as the fallback account.

#### Scenario: Only the machine's sign-in
- **GIVEN** no Claude account but `pc`
- **WHEN** the owner opens AI accounts and a Claude chat's account menu
- **THEN** AI accounts has no card and says which folder it reads, the header names the chat's account "Claude", and nothing on the page says "This PC"

#### Scenario: A local model
- **WHEN** the owner opens a Claude chat's account menu with a local model on
- **THEN** the model's row says "No usage limit"

### Requirement: CON-303 The owner orders the accounts
Each account card of AI accounts and each account row of an account menu SHALL have a six-dot grip at its start: holding
and moving it (mouse, touch, iPhone), or ↑ and ↓ on it, SHALL move the account among those of its engine. The order SHALL
be one console setting, `account_order` (one list per engine), shared by AI accounts and every account menu. Accounts
not in it SHALL come last; names with no account SHALL be ignored. The grip SHALL never pick the account.

#### Scenario: Drag in Settings
- **GIVEN** the Claude accounts work, home and side
- **WHEN** the owner drags side's grip above work in AI accounts
- **THEN** the cards are side, work, home, and the chat's account menu lists them in the same order

#### Scenario: Keyboard
- **WHEN** the owner focuses home's grip in an account menu and presses ↑
- **THEN** home moves one place up, the grip keeps the focus, a screen reader hears the new place, and the order is saved with a toast

#### Scenario: The save fails
- **WHEN** the console refuses the new order
- **THEN** the old order comes back with an error toast

#### Scenario: A new and a removed account
- **GIVEN** the order side, gone, work and the accounts work, side and new
- **WHEN** the page draws the accounts
- **THEN** they are side, work, new, with no error

### Requirement: CON-304 An upload goes on after a failure
A file or photo from the message box SHALL go up in pieces of `upload_chunk_kb` (256) with its upload id, offset and size.
The console SHALL keep an unfinished upload in memory for `upload_keep` seconds (600) and add a whole piece only at its own
offset. A failed piece SHALL be tried again after `upload_backoff` seconds (1), doubled each time, at most `upload_tries`
times (5) in a row, while the tile keeps its percent; then one `.note.bad` line SHALL be the only error.

#### Scenario: A piece at another offset
- **WHEN** a piece's offset is not the size the console has
- **THEN** the console answers HTTP 409 with its own offset, adds nothing, and the page goes on from that offset

#### Scenario: The last piece
- **WHEN** the last piece lands
- **THEN** the answer is the same as a whole upload's (CON-54), and a whole upload in one request still works

#### Scenario: The line drops in the middle
- **GIVEN** a 1 MB photo in four pieces
- **WHEN** the connection drops during the third piece (cut short, or no answer in `upload_wait` seconds) and comes back
- **THEN** the page tries the third piece again after the backoff, the tile keeps 50%, and the console gets only the missing bytes

#### Scenario: The piece landed but its answer was lost
- **WHEN** the page sends a piece again that the console already has
- **THEN** the console answers 409 with its offset and the page goes on from that offset

#### Scenario: Out of tries
- **GIVEN** `upload_tries` 2 and a console that cannot be reached
- **WHEN** the owner attaches a photo
- **THEN** after two tries the tile goes away and one `.note.bad` line names the file; no toast

## MODIFIED Requirements

### Requirement: CON-41 Every account is listed, and a missing one is explained
The AI accounts card SHALL list every account of the console's store (`/api/state` `accounts`), the same ones `dalan console accounts list` prints for the same folder. The machine's own sign-in (`pc`) is never a card (CON-302). When no other account exists, the card SHALL say which folder the page reads, so a command that wrote to another folder is easy to see.

#### Scenario: Accounts added by the terminal
- **GIVEN** `dalan console accounts add work` ran on the console's folder
- **WHEN** the owner opens Settings
- **THEN** the card lists `work`, and the chat bar offers the switch

### Requirement: CON-54 A photo is shown, not a path
A PNG, JPEG, GIF or WebP photo sent from the page (📎, paste, drop) SHALL be made smaller in the browser, then kept only in memory (an hour) and sent to Claude as an image block, with no path in the text. The message box SHALL show it at once as a tile with the upload percent; the user bubble SHALL show it, live and from the transcript, and a tap SHALL open it large. Only a signed-in page SHALL get a photo. Other files, or a photo over `image_mb`, SHALL be saved and sent as a path.

#### Scenario: Paste a screenshot
- **WHEN** the owner pastes a screenshot into the message box
- **THEN** a thumbnail of that screenshot shows in the box with a remove button, and nothing new is written to the uploads folder

#### Scenario: Send it
- **WHEN** the owner sends the message with the photo
- **THEN** Claude gets the text and an image block with the photo, the text has no path, and the bubble shows the photo

#### Scenario: Open the session again
- **WHEN** the session is opened again later
- **THEN** the bubble shows the photo, read from the session's transcript (GET `/api/image`); a session outside the projects is refused

#### Scenario: Codex
- **WHEN** the session runs on Codex and the message has a photo
- **THEN** Codex gets it as a temporary file only the user can read, deleted when the turn ends

#### Scenario: A PDF or a big photo
- **WHEN** the owner attaches a PDF, or a photo bigger than `image_mb`
- **THEN** it is saved to the uploads folder and its path goes in the text, as before

#### Scenario: A big screenshot on a phone
- **WHEN** the owner pastes a 1179×2556 PNG screenshot
- **THEN** its square tile shows at once with the upload percent, and the upload is a JPEG of at most 1568 px on its longest side (Claude's own limit); a GIF, or a photo the change would not make smaller, goes as it is

#### Scenario: The upload hangs
- **WHEN** a piece of an upload has not finished after `upload_wait` seconds (90)
- **THEN** that piece is tried again as a failed one (CON-304); after the last try the tile goes away and one error line says to try again

### Requirement: CON-75 One account menu for the app and for a chat
The console SHALL have one account menu for a chat, opened from the header's usage rings while the chat is open (CON-119); outside a chat the header
shows the app's default, whose panel shows only its usage (CON-182) and whose default is picked in Settings. A chat's pick
SHALL NOT change the app's default. Its rows SHALL be the
Claude accounts with their usage, in the owner's order (CON-303), then the local models that are on. The machine's own
sign-in (`pc`) SHALL never be listed (CON-302). The menu SHALL fit the screen.

#### Scenario: A chat goes on with a local model
- **GIVEN** a Claude session and a local model that is on
- **WHEN** the owner opens the account menu in the chat and taps the local model
- **THEN** the chat goes on with that model, and the header button shows the model's name
- **AND** a later tap on a Claude account brings the chat back to Claude on that account
- **AND** on the sessions list the header shows the app's default, and new sessions still start on it

#### Scenario: The app's default from the header
- **GIVEN** no chat is open
- **WHEN** the owner opens the header's panel
- **THEN** it shows the default account's usage with Token history and AI accounts under it, and no account to pick
- **AND** new sessions start on the default picked in Settings, and an open session keeps its own

#### Scenario: This PC is not listed
- **GIVEN** the accounts pc and Work
- **WHEN** the owner opens the menu, with either one in use
- **THEN** Work is listed and pc is not

#### Scenario: A local model as the choice
- **WHEN** a local model is the choice of the app or of a chat
- **THEN** its button shows the model's name in place of the usage ring

#### Scenario: A Codex chat
- **WHEN** the owner opens the menu of a Codex chat
- **THEN** it lists the Codex accounts (CON-64)

### Requirement: CON-239 One grid of AI account cards
Settings → AI accounts SHALL show every Claude account, and every Codex account (when Codex is installed) in one grid of cards,
in the owner's order of each provider (CON-303); the machine's own sign-in (`pc`) is never a card (CON-302). A tap on a card SHALL make it the default of its provider for new conversations. There SHALL be no "Codex
accounts" row; the old Codex address SHALL open AI accounts.

#### Scenario: Card content
- **WHEN** the owner looks at a card
- **THEN** it shows the provider icon, name, "Provider · id", the note, Edit and Remove, a pill "Claude default" or "Codex default" on its provider's default, and the 5-hour and weekly bars with "Resets in …": used for Claude, left for Codex (CON-301), or why there are none

#### Scenario: Two providers
- **GIVEN** Claude accounts pc and work (the default), Codex accounts pc, side and gm
- **WHEN** the owner opens AI accounts
- **THEN** three cards share one grid (work, side, gm), work carries the Claude default pill, and a tap on side makes it Codex's default

### Requirement: CON-243 Model rows
A row of the default model list SHALL show its engine's icon in a tile, the model's readable name ("Sonnet", "Opus 5.5",
"Default model"), one grey line (for the Claude families what they are for, for the default "The engine's own default model",
for a local model "No usage limit", else the id) and a round check at the end. It SHALL never show a raw id as its name.

#### Scenario: Three Claude models
- **GIVEN** the models default, sonnet and claude-opus-5-5
- **WHEN** the owner opens Settings → Models
- **THEN** the rows are named Default model, Sonnet and Opus 5.5, each with an icon, one line and a check

