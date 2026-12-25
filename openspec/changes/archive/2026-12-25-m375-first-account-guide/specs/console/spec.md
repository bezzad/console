## ADDED Requirements

### Requirement: CON-452 Whether an AI account can be used
`/api/state` SHALL say for each engine whether this computer's own sign-in can be used (`signed_in`: true, false, or null when
not known), from the program's file or status command, never by a call to a model, and read it again after `sign_in_ttl` seconds.
The page SHALL see no usable account only when both are false, no added account is signed in and the default is not a local
model. An unknown state SHALL change nothing on the page.

#### Scenario: Nobody signed in
- **GIVEN** a computer where neither Claude nor Codex is signed in, and no added account
- **WHEN** the page reads its state
- **THEN** `signed_in` is false for both

#### Scenario: Signed in without a file
- **GIVEN** a computer where `claude auth status` says it is signed in and there is no credentials file
- **WHEN** the page reads its state
- **THEN** `signed_in.claude` is true

#### Scenario: Not known
- **GIVEN** a status command that does not answer
- **WHEN** the page reads its state
- **THEN** `signed_in` is null for that program, and the page looks as it does with an account

### Requirement: CON-453 The welcome of a console with no AI account
With no usable account (CON-452) an empty new chat SHALL show, in place of its usual empty state (CON-191), "Add an AI account
to start", one line on what the console does, and two choices, Claude and Codex, that open the guide (CON-456, CON-458).
"Not now" SHALL hide it, kept in this browser; then the empty chat SHALL show one short box with "Add account". It SHALL never
show while the state is loading, unknown or unreadable, nor to a user with a usable account.

#### Scenario: First run
- **GIVEN** a console with no usable account
- **WHEN** the user opens it
- **THEN** home shows the title, one line, Claude and Codex, and a press on Codex opens AI accounts with the Codex steps

#### Scenario: Skipped
- **GIVEN** the welcome
- **WHEN** the user presses Not now and opens the page again
- **THEN** the welcome does not come back, and Add AI account in Settings > AI accounts opens the same guide

#### Scenario: A working account
- **GIVEN** one added account, or a computer that is signed in
- **WHEN** the user opens the console
- **THEN** home is as before

### Requirement: CON-454 The header's usage button with no account
With no usable account the header's usage button SHALL say "Add account" in place of empty rings, and a press SHALL open
Settings > AI accounts with the guide open, never an empty panel. With an account CON-119 and CON-182 hold.

#### Scenario: A press on the empty usage
- **GIVEN** no usable account, on a 320 px wide phone
- **WHEN** the user presses Add account in the header
- **THEN** AI accounts opens with the guide, and the header fits the screen

### Requirement: CON-455 A message with no account to run on
A message sent with no usable account, on a model that is not local, SHALL not start a chat. The page SHALL say that an
account is needed, with a button that opens the guide, and the typed text SHALL stay in the box.

#### Scenario: Send without an account
- **GIVEN** no usable account and the text "hello" in the box
- **WHEN** the user sends it
- **THEN** a question says there is no AI account yet, Add account opens the guide, and "hello" is still in the box

### Requirement: CON-456 The Claude steps
For Claude the guide SHALL show numbered steps: install Claude Code (only when missing, CON-282); run `claude setup-token`, with
Copy and a button to a new Terminal tab; sign in in the browser and paste its code back when there is one; paste the token, name
the account, Add. It SHALL say which plans make the token, that it lasts one year, stays on this computer only and is for nobody
else.

#### Scenario: The line is typed, not run
- **GIVEN** the Claude steps and an open shell tab
- **WHEN** the user presses Open the terminal
- **THEN** a new tab opens and gets `claude setup-token` with no Enter, and a button there leads back to the steps

#### Scenario: The shell is off
- **GIVEN** the shell turned off
- **WHEN** the user opens the Claude steps
- **THEN** the line and Copy show, and no terminal button

### Requirement: CON-457 The token field
The token field SHALL drop spaces, line breaks and invisible marks from what is pasted, and SHALL say in plain words, beside the
field, that a text is not a token, without sending it. A token SHALL never be shown, logged, put in an address or kept in the
browser, and the field SHALL be empty after the add and after Cancel.

#### Scenario: A token broken into lines
- **GIVEN** a token copied from a phone's terminal with spaces and line breaks in it
- **WHEN** the user pastes it and presses Add
- **THEN** the whole token without them reaches the console once

#### Scenario: The whole terminal screen
- **GIVEN** the terminal's Copy, which takes the whole screen
- **WHEN** the user pastes it
- **THEN** only the token is in the field

#### Scenario: A wrong text
- **WHEN** the user pastes "hello" and presses Add
- **THEN** the field says it must start with sk-ant-, and nothing is sent

### Requirement: CON-458 The Codex steps
For Codex the guide SHALL show numbered steps: install Codex (only when it is missing); name the account; sign in. After Sign in
the page SHALL show the one-time code with Copy, then the button of the sign-in page, SHALL wait and SHALL add the account by
itself (CON-63), also after the page was loaded again. An expired code and a failed sign-in SHALL be said in plain words with
Try again; Cancel SHALL end the sign-in.

#### Scenario: It adds itself
- **GIVEN** the code on the page
- **WHEN** the user signs in on the browser's page
- **THEN** the page says the account is ready, without another press

#### Scenario: The code expired
- **GIVEN** a code nobody used in time
- **WHEN** Codex ends the sign-in
- **THEN** the page says the code expired, and Try again gives a new code for the same name

### Requirement: CON-459 The account is ready
After an add the page SHALL say "The account is ready". When the added account is the default it SHALL offer one button that
opens a new chat with the message box ready. When Claude refuses the new token, the page SHALL say so and lead back to the
token field with the names kept. An added account SHALL become the default only when the present default is this computer's own
sign-in and that is signed out, and the default model is not local; else the default stays (CON-321).

#### Scenario: The first account
- **GIVEN** no usable account
- **WHEN** the user adds the Claude account `work`
- **THEN** `work` is the default, and Start the first chat opens a new chat on it

#### Scenario: A later account
- **GIVEN** the default account `work`
- **WHEN** the user adds the Codex account `side`
- **THEN** `work` is still the default

## MODIFIED Requirements

### Requirement: CON-241 Add AI account is a card under the grid
Add AI account SHALL open a card under the grid: Provider on top, then the numbered steps of that provider (CON-456, CON-458).
The fields are in the steps, in two columns: Name (id) and Display name, Note across; for Claude the token, for Codex the
connection method (ChatGPT sign-in or API key) and the key. Edit SHALL open the same kind of card. Only one of the two SHALL be
open.

#### Scenario: Provider
- **WHEN** the owner opens Add AI account and picks Codex
- **THEN** the token field is hidden and the connection method shows
