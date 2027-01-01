# console Specification

## Purpose
Defines the console: the web page for AI chat and a terminal on the user's own computer, one program that listens on loopback only; its data, access, token isolation, shell, launcher and updates. User guide: `docs/CONSOLE.md`. Rule IDs with AGT, SITE, CLI, DEL or OPS are rules of Dalan, in its own repository.

## Requirements

### Requirement: CON-01 One file, zero packages
The console SHALL be the program `console` (CON-470): one native file per system and CPU. It SHALL use no package: only the .NET base library and P/Invoke to the system, with no Native AOT or trim warning. Its page SHALL be inside the file; nothing loads from another host.

#### Scenario: Built once
- **WHEN** the release builds the program
- **THEN** it is one file with no warning, and `console info` works from it

### Requirement: CON-03 The console folder
All console data SHALL live in one folder: Linux `~/.config/dalan/console`, macOS `~/Library/Application Support/dalan/console`, Windows `%APPDATA%\dalan\console` (`DALAN_CONSOLE_HOME` moves it). The folder SHALL be mode 0700 and every file in it 0600, with no temporary file left.

#### Scenario: Modes
- **WHEN** `console init` runs the first time on Linux
- **THEN** the folder has mode 0700 and `store`, `key` and `audit.sealed` 0600

### Requirement: CON-04 The sealed store
Settings, secrets and accounts SHALL be one JSON document sealed with AES-GCM-256 (`DLC1`, nonce, tag, ciphertext), written to a temporary file, flushed and renamed. The key SHALL be 32 random bytes made once per PC in the file `key` (0600; on Windows sealed with DPAPI for the current user), never in the executable. No token or secret SHALL be in the folder in the clear.

#### Scenario: Wrong key
- **GIVEN** a store sealed with one key
- **WHEN** the key file is another
- **THEN** the console does not open the store

### Requirement: CON-07 Audit log
Each setting change, account change, session change, shell start and stop and refused login SHALL be one sealed line appended to `audit.sealed`, with tokens scrubbed. `console audit [N]` SHALL print the last lines.

#### Scenario: Read by the CLI
- **WHEN** an account is added
- **THEN** `console audit` prints that event and no token

### Requirement: CON-17 AI chat in a project
The console SHALL run Claude by its stream-json protocol only in the folders of a project the owner names with `console projects add`, or in the console's own general chats folder (CON-181); a session outside them SHALL be refused, and a missing folder or `/` SHALL not be a project folder.

#### Scenario: Outside
- **WHEN** the page opens a session whose folder is in no project
- **THEN** it gets an error and no Claude starts

### Requirement: CON-25 The gateway gate
With `auth proxy` (the default) every request SHALL carry the gateway secret made by `console init`; then the console SHALL set an HttpOnly, SameSite=Strict cookie, and every POST SHALL need its CSRF token and no foreign `Origin`. Every answer SHALL carry a CSP, `nosniff` and `no-referrer`. A static file SHALL be served only by its exact embedded name.

#### Scenario: No secret
- **WHEN** a request comes without the gateway secret
- **THEN** it gets 401

### Requirement: CON-26 Behind Dalan's passkey
With `auth dalan` the console SHALL answer only a request from the local agent (CON-85) forwarded for its `url` after a passkey check (CON-467), while that site still sends a visitor to Dalan's passkey page (SITE-29); otherwise 401.

#### Scenario: Wrong host
- **WHEN** a request is forwarded for another host
- **THEN** it gets 401

### Requirement: CON-27 One token per Claude
Every Claude the console starts SHALL get `CLAUDE_CODE_OAUTH_TOKEN` in its environment and in its own 0600 settings file: the chosen account's token, or empty for the PC's own login, so no other token leaks in. The settings file SHALL be gone when that Claude ends, and `~/.claude/settings.json` SHALL never be written.

#### Scenario: Account switch
- **WHEN** the page switches an open chat to another account
- **THEN** the same session resumes with the new account's token only

### Requirement: CON-30 Copy a code block
Every code block of the console chat (a fenced block in an answer, the input and the output of a tool, a permission box) SHALL have a copy button at its top right, in both languages, on a phone, in the light and the dark theme. The button SHALL copy only the text of its block, and say so with a short message.

#### Scenario: Copy
- **WHEN** the owner presses the button of a code block
- **THEN** the clipboard holds the text of that block, nothing else

### Requirement: CON-31 The project on the title
The chat header SHALL show the project of the session on the title's grey line and as the tile before the title
(CON-163), for a new session ("New session" and the project name) and for an open one, so the owner sees which project
is picked.

#### Scenario: New session
- **WHEN** the owner starts a new session in the project `ArcaneBot`
- **THEN** the chat header shows the title and `ArcaneBot` under or beside it

### Requirement: CON-32 One session, one account
Each chat SHALL run on its own Claude account, shown on the app header's usage rings while the chat is open (CON-119), which open a menu
that lists the accounts. Picking another SHALL switch only that session: it resumes on the new account (CON-27), after
the current answer; the default account SHALL NOT change. The default account (the header outside a chat, and
Settings) SHALL be used only by sessions made after it changes. A session SHALL reopen on the account it last ran on.

#### Scenario: Only this session
- **GIVEN** two open chats on the account `pc`
- **WHEN** the page switches the first one to `work`
- **THEN** the first resumes its session with `work`'s token and the second still runs on `pc`
- **AND** the default account is still `pc`

#### Scenario: Default account
- **GIVEN** an open chat on `pc`
- **WHEN** the owner makes `work` the default account
- **THEN** the open chat stays on `pc`, and a new session starts on `work`

#### Scenario: Reopen
- **GIVEN** a session switched to `work` and closed
- **WHEN** the page reopens it
- **THEN** it runs on `work`

### Requirement: CON-33 One memory for every account and engine
The console SHALL keep a memory of rules, for all projects or one, in the sealed store (CON-04), at most
`memory_chars` characters. Every Claude SHALL get its project's memory in its system prompt, every Codex chat before
its first turn and after a change, on any account, model or engine; a change SHALL reach an open chat at its next
message. A text-only chat of the AI Gateway SHALL get none (CON-511). ⚙︎ Settings → Memory and `console memory` SHALL show and
change it, audited (CON-07).

#### Scenario: Claude gets it
- **GIVEN** the memory "never push to main" for all projects
- **WHEN** a chat starts its Claude on any account
- **THEN** its system prompt has "never push to main"

#### Scenario: After an account switch
- **GIVEN** a chat with the memory in its prompt
- **WHEN** the page switches it to another account
- **THEN** the new Claude's system prompt has the same memory

#### Scenario: Codex gets it
- **WHEN** a chat sends its first message to Codex
- **THEN** the prompt Codex gets starts with the memory

#### Scenario: One project
- **GIVEN** a rule for the project `work`
- **WHEN** a chat of another project starts
- **THEN** its prompt does not have that rule

#### Scenario: Too long
- **WHEN** a rule would make the memory longer than `memory_chars`
- **THEN** it is refused and the memory stays as it was

#### Scenario: A request of another program
- **GIVEN** a rule for all projects
- **WHEN** a text-only request of the AI Gateway runs, on Claude or Codex
- **THEN** nothing the engine gets has that rule

### Requirement: CON-34 Remember only with the owner's yes
The console SHALL tell every engine to end a reply with `[[console:remember]] <text>` when the owner asks it to
remember something. The console SHALL NOT save it by itself: the page SHALL show it as a card (save for this project,
save for all, no), and only the owner's answer SHALL save it, so text an engine read in a file or a web page cannot
plant a rule. The marker SHALL NOT be shown in the reply.

#### Scenario: Owner says yes
- **WHEN** Claude's reply ends with `[[console:remember]] Always answer in Persian`
- **THEN** the page gets a remember card, the memory is unchanged, and after the owner saves it the memory has the rule

#### Scenario: Owner says no
- **WHEN** the owner answers no
- **THEN** the memory is unchanged

### Requirement: CON-35 Restart from the page
⚙︎ Settings SHALL show the console's version and data folder, and a Restart button. Restart SHALL read everything
again from the store (settings, accounts) and SHALL tell the page; when a launcher runs the console (CON-472, also
under `dalan`), the console SHALL also exit so it is started again. `console accounts add`
and `list` SHALL print the data folder, so a store of another user or folder is easy to see.

#### Scenario: An account added from the command line
- **GIVEN** a running console
- **WHEN** `console accounts add work` runs on the same folder
- **THEN** the next `/api/state` lists `work`

#### Scenario: Restart by hand
- **GIVEN** a console run with `console serve`
- **WHEN** the page posts Restart
- **THEN** it answers with `restarting: false` and the state read again, and the console keeps running

#### Scenario: Restart in the service
- **GIVEN** a console run by `dalan` as a service, beside the site `shop`
- **WHEN** the page posts Restart
- **THEN** the console starts again and `shop` stays online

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

### Requirement: CON-38 No product name in the console's guide
The console guide page and its texts SHALL NOT name a coding product ("Claude Code"). The console is described as AI chat and a terminal on the user's own computer; the guide only explains how to install and turn it on.

#### Scenario: Guide wording
- **WHEN** the guide texts are read in Persian and English
- **THEN** none of them contains "Claude Code"

### Requirement: CON-38 A new version reaches the open page
The console's static files SHALL be sent with `Cache-Control: no-cache`. An open page SHALL check the build (every minute, when it comes to the front, when it is back online). When it differs, the page SHALL first bring the new build (CON-626) and then reload; when a typed draft stops that, or the new build cannot be kept, it SHALL show a banner with a Reload button instead of staying silent. That button SHALL always lead to the new build.

#### Scenario: New build while a draft is typed
- **GIVEN** the page is open with text in the message box
- **WHEN** the server reports another build
- **THEN** a banner with a Reload button shows and the draft is kept

#### Scenario: The new build cannot be kept
- **GIVEN** a page opened from the phone, and a new build whose files cannot be kept
- **WHEN** the owner presses Reload in the banner
- **THEN** the new build comes from the console

### Requirement: CON-39 Select mode
The Sessions page SHALL have a Select button that turns select mode on and off. A long press on a card SHALL turn it on and tick that card. In select mode every card SHALL show a checkbox of at least 40 px (its own tap target) and a tap on a card SHALL tick or untick it and SHALL NOT open the session. Select mode SHALL end with Cancel or when nothing is ticked and the Select button is pressed. This replaces the always-visible small checkbox of CON-36.

#### Scenario: Tap in select mode
- **GIVEN** select mode is on
- **WHEN** the owner taps a session card
- **THEN** the card is ticked and the session is not opened

#### Scenario: Long press
- **WHEN** the owner presses a card for more than half a second
- **THEN** select mode is on and that card is ticked

### Requirement: CON-40 Hard refresh
⚙︎ Settings SHALL have a Hard refresh button beside Restart. It SHALL remove the page's service worker and caches and load the page again from the console.

#### Scenario: Hard refresh
- **WHEN** the owner presses Hard refresh
- **THEN** the page loads again, with no service worker or cache of the old one left

### Requirement: CON-41 Every account is listed, and a missing one is explained
The AI accounts card SHALL list every account of the console's store (`/api/state` `accounts`), the same ones `console accounts list` prints for the same folder. The machine's own sign-in (`pc`) is never a card (CON-302). When no other account exists, the card SHALL say which folder the page reads, so a command that wrote to another folder is easy to see. The card SHALL show no stray text such as "null".

#### Scenario: Accounts added by the terminal
- **GIVEN** `console accounts add work` ran on the console's folder
- **WHEN** the owner opens Settings
- **THEN** the card lists `work`, and the chat bar offers the switch

### Requirement: CON-42 Voice dictation in the message box
The message box SHALL have a microphone button when the browser has speech recognition (`SpeechRecognition` or `webkitSpeechRecognition`) or CON-545 is on, and SHALL NOT show it otherwise. Pressing it when ready SHALL start listening; the words SHALL appear in the box while the owner speaks (interim results), after any text already there, and pressing it again SHALL stop. The same box serves the new-session start and the chat.

#### Scenario: Speaking
- **GIVEN** the browser has speech recognition and the box holds "hello"
- **WHEN** the owner presses the microphone and speaks, and the browser reports an interim result
- **THEN** the box shows "hello" followed by the heard words, and the button is active until it is pressed again

#### Scenario: No speech recognition
- **WHEN** the browser has no speech recognition and CON-545 is off
- **THEN** there is no microphone button

### Requirement: CON-44 Listening state and privacy
While listening the button SHALL look active (colour and a label for screen readers, never colour alone). Sending the message, an error, or the browser ending the recognition SHALL stop listening; a refused microphone SHALL show an error toast. The voice is heard by the browser's own speech service, or on the device itself (CON-545); the console SHALL NOT upload it.

#### Scenario: Refused microphone
- **WHEN** the browser reports that the microphone is not allowed
- **THEN** an error toast shows and the button is not active

### Requirement: CON-43 Dictation language
Dictation SHALL use the language picked in Settings → Language (CON-166), else the page's: `fa-IR` in Persian,
`en-US` in English. A long press on the microphone (or a right click, or the menu key) SHALL open a small menu with
Persian and English; the pick is kept on this device, also when the page's language changes. There SHALL be no separate
language button; a tiny badge on the microphone SHALL show the language without making the box wider.

#### Scenario: English on a Persian page
- **GIVEN** the page is in Persian
- **WHEN** the owner long-presses the microphone and picks English, then taps the microphone
- **THEN** recognition starts with `en-US`

#### Scenario: Tap
- **WHEN** the owner taps the microphone
- **THEN** dictation starts or stops and no menu opens

### Requirement: CON-48 The console has no bare text link
Every `<a>` of the console page SHALL be an `a.button` or its logo (`a.brand`). The console SHALL NOT have `button.link`. Only the AI's own answer keeps link text (it is content).

#### Scenario: Shell needs a new login
- **GIVEN** an open shell tab whose login expired
- **WHEN** the console asks to log in again
- **THEN** "Log in again" is a small primary button under the terminal

### Requirement: CON-46 A refused microphone is explained step by step
When speech recognition reports `not-allowed`, the page SHALL show its own box (not a short toast) with the steps for this device. It SHALL NOT say that the keyboard's microphone types a given language.

#### Scenario: iPhone Home Screen app
- **GIVEN** the console is open as an iPhone Home Screen app
- **WHEN** speech recognition reports `not-allowed`
- **THEN** the box lists the same Settings steps as in a browser, and never says iOS does not allow it there

#### Scenario: iPhone in a browser
- **WHEN** speech recognition reports `not-allowed` in Safari or Chrome on an iPhone
- **THEN** the box lists the Settings steps (microphone, Enable Dictation, open the page again)

#### Scenario: Another browser
- **WHEN** speech recognition reports `not-allowed` in a desktop browser
- **THEN** the box shows the lock icon steps and the button is not active

### Requirement: CON-51 Each speech error says its own cause
Only `not-allowed` SHALL be explained as a refused permission (CON-46). `service-not-allowed` and `language-not-supported` SHALL say, on every device, that its speech recognition has no such language, and offer a button that starts dictation in the other language. Every error box SHALL show the error code and the language.

#### Scenario: Language not supported
- **WHEN** speech recognition reports `language-not-supported` for Persian
- **THEN** the box says the speech recognition has no Persian, not that permission was refused

#### Scenario: Persian on an iPhone
- **GIVEN** the console as an iPhone Home Screen app, speaking Persian
- **WHEN** speech recognition reports `service-not-allowed`
- **THEN** the box says this device has no Persian speech recognition, not that permission was refused
- **AND** its English button starts dictation in English

### Requirement: CON-52 A silent end is not silence
A recognition that ends within five seconds with no words and no error SHALL show a message that nothing was heard. Starting dictation SHALL NOT focus the message box.

#### Scenario: Nothing heard
- **WHEN** the recognition ends a second after it started with no result and no error
- **THEN** a message says nothing was heard

### Requirement: CON-49 The terminal keys stay above the phone keyboard
While a phone keyboard is open, the console page SHALL fit the part of the screen the keyboard leaves (`visualViewport`), so the terminal's key bar and the chat's message box sit right above the keyboard; the bottom tabs SHALL be hidden until it closes. The message box SHALL then grow to at most 25% of the visible height. The key bar SHALL have no Reconnect key and SHALL be hidden on a computer.

#### Scenario: Typing in the terminal on a phone
- **GIVEN** the Terminal tab on a phone
- **WHEN** the keyboard opens and covers the lower half of the screen
- **THEN** the key bar is fully above the keyboard, the tabs are hidden, and they come back when the keyboard closes

#### Scenario: The browser's bars, no keyboard
- **GIVEN** the console in a phone browser (not the installed app)
- **WHEN** the browser shows its own top and bottom bars and no text field is focused
- **THEN** the bottom tabs stay: only a focused text field counts as an open keyboard

#### Scenario: Reconnect
- **WHEN** the shell's connection drops
- **THEN** it connects again by itself; there is no Reconnect key, and the bars above the terminal are the tab bar and its tool row (CON-71, CON-169)
- **AND** there is no empty band under the key bar

#### Scenario: A long message with a photo on a phone
- **GIVEN** a chat on a phone with a photo attached and a long message in the box
- **WHEN** the keyboard opens and covers the lower half of the screen
- **THEN** the whole message box and its send button are above the keyboard

### Requirement: CON-53 Check for update from the page
Under its launcher (`console start`, also when `dalan` runs it), ⚙︎ Settings → Console SHALL have a **Check for update** button beside Restart. It SHALL run the update of CON-473, show each step live on the button, let the launcher switch with its health check (CON-472), and load the page again with the version now running. Only the owner SHALL reach it, and each run SHALL be audited.

#### Scenario: A new release
- **GIVEN** 2.5.0 runs and the newest release is 2.6.0
- **WHEN** the owner presses Check for update
- **THEN** the button shows checking, the download's percent, the signature check, then "2.5.0 → 2.6.0 · Restarting…"; the launcher switches to 2.6.0 and the page says "Updated: 2.5.0 → 2.6.0"

#### Scenario: Downloaded before
- **GIVEN** 2.6.0 is downloaded and waits while 2.5.0 still runs
- **WHEN** the owner presses Check for update
- **THEN** nothing is downloaded again and the launcher switches to 2.6.0

#### Scenario: Up to date or a failed check
- **WHEN** the release is the version that runs, or its signature or file is wrong
- **THEN** a toast says so and nothing restarts

#### Scenario: Run by hand
- **GIVEN** a console run with `console serve`
- **THEN** the button is not shown and `POST /api/update` answers 409

### Requirement: CON-60 Dictation stops and starts again cleanly
A new dictation SHALL start only after the previous recognition has ended. Results that arrive from an ended or stopped recognition SHALL NOT change the message box. When the browser repeats the whole phrase in each new result, the phrase SHALL appear once.

#### Scenario: Stop, edit, start again
- **WHEN** the owner stops dictation, edits the text and starts dictation again
- **THEN** new words are typed after the edited text, and late words from the first dictation are not

### Requirement: CON-61 A send waits for a dropped stream
When the session's event stream is down but the session is not ended, a sent message SHALL be kept, the stream SHALL reconnect at once, and the message SHALL be sent when it is back. The box SHALL keep the message until the console takes it (CON-113).

#### Scenario: Send while reconnecting
- **WHEN** the stream dropped and the owner sends a message
- **THEN** the page says it is reconnecting, and the message reaches the session after the stream is back

### Requirement: CON-54 A photo is shown, not a path
A PNG, JPEG, GIF or WebP photo sent from the page (📎, paste, drop) SHALL be made smaller in the browser, then stored under CON-381. Within `image_mb` the console SHALL also send Claude an image block from memory. The message box SHALL show a tile with the upload percent; the bubble SHALL show the photo once, and a tap opens it large. Only a signed-in page gets a photo; the working path (CON-384) goes to the agent only.

#### Scenario: Paste a screenshot
- **WHEN** the owner pastes a screenshot into the message box
- **THEN** a thumbnail of that screenshot shows in the box with a remove button, and nothing new is written to the uploads folder

#### Scenario: Send it
- **WHEN** the owner sends the message with the photo
- **THEN** Claude gets the text and an image block with the photo, the bubble shows the photo once and hides the working path

#### Scenario: Open the session again
- **WHEN** the session is opened again later
- **THEN** the bubble shows the photo, once, using the stored file when available and the transcript for older photos; a session outside the projects is refused

#### Scenario: Codex
- **WHEN** the session runs on Codex and the message has a photo
- **THEN** Codex gets it as a temporary file only the user can read, deleted when the turn ends

#### Scenario: A PDF or a big photo
- **WHEN** the owner attaches a PDF, or a photo bigger than `image_mb`
- **THEN** the console stores it and sends the working path to the agent

#### Scenario: A big screenshot on a phone
- **WHEN** the owner pastes a 1179×2556 PNG screenshot
- **THEN** its square tile shows at once with the upload percent, and the upload is a JPEG of at most 1568 px on its longest side (Claude's own limit); a GIF, or a photo the change would not make smaller, goes as it is

#### Scenario: The upload hangs
- **WHEN** no byte of a piece has moved for `upload_wait` seconds (90)
- **THEN** that piece is tried again as a failed one (CON-304), and the photo stays in its tile

### Requirement: CON-66 Console design system
The embedded console SHALL use Dalan's shared CSS and its own tokens and component styles. Its actions SHALL use the console Button or the same component class in static markup.

#### Scenario: Shared foundations
- **WHEN** the console's first-party styles and markup are checked
- **THEN** raw pixel lengths and colors SHALL be confined to token definitions
- **AND** actions SHALL use the shared Button component

#### Scenario: Review the components
- **WHEN** a reviewer opens the console component gallery in Persian or English
- **THEN** buttons, icon buttons, status pills, popovers, cards and selection rows SHALL be available to inspect in both themes and on a narrow phone

### Requirement: CON-67 Automatic update only when the console is idle
Under its launcher, ⚙︎ Settings → App SHALL have an **Automatic update** switch (`auto_update`, on by default, audited). When on, the console SHALL check for an update (CON-53) every `auto_update_check` seconds, and SHALL switch to a new version only when the console is idle. When off, nothing SHALL be checked or switched by itself.

#### Scenario: Idle
- **WHEN** no chat works or waits for an answer, no Claude session on the PC is busy, and for `auto_update_quiet` seconds nobody used the page or a terminal and no Claude or Codex terminal printed anything
- **THEN** the console is idle, and a downloaded update is switched to

#### Scenario: Claude is working
- **GIVEN** automatic update is on and a newer release is out
- **WHEN** a chat's Claude is answering, or a Claude session on the PC is busy
- **THEN** the console does not restart; it switches only after all of it has been idle for `auto_update_quiet` seconds

#### Scenario: The owner types
- **GIVEN** a downloaded update waits
- **WHEN** the owner typed in a terminal a minute ago
- **THEN** the old version keeps running, and the button says the update installs when idle

#### Scenario: Switch off
- **WHEN** the owner turns Automatic update off
- **THEN** the console checks nothing by itself, and nothing is switched to until the owner presses Check for update

#### Scenario: Install now
- **GIVEN** a downloaded update waits for an idle console
- **WHEN** the owner presses the button
- **THEN** the launcher switches at once, as in CON-53

### Requirement: CON-62 Codex accounts
The console SHALL know Codex accounts: "This PC" (`pc`, the PC's own `codex login`) and named accounts. Codex SHALL
run on a named account with `CODEX_HOME` set to the account's own 0700 folder inside the console's folder, which holds
its own `auth.json`; every other entry of the PC's Codex folder SHALL be linked into it, so a thread goes on on any
account. A run on `pc` SHALL get no `CODEX_HOME` from the console.

#### Scenario: A run on a named account
- **GIVEN** the Codex account `work`
- **WHEN** a chat on `work` sends a Codex message
- **THEN** Codex runs with `CODEX_HOME` set to `work`'s folder, whose `sessions` is a link to the PC's Codex sessions

#### Scenario: A run on this PC
- **GIVEN** a chat on the Codex account `pc`
- **WHEN** it sends a Codex message
- **THEN** Codex runs without a `CODEX_HOME` set by the console

### Requirement: CON-63 Add a Codex account
⚙︎ Settings → Codex accounts SHALL add an account with a name, a display name, a note and one way: sign in with
ChatGPT (`codex login --device-auth`; the page shows the sign-in address as a button and the code with a copy button)
or an API key (`codex login --with-api-key`, the key on stdin only). The account SHALL be saved only after the sign-in
worked. `console codex-accounts add NAME [--api-key]` SHALL do the same on the PC.

#### Scenario: Sign in with ChatGPT
- **GIVEN** the add form with the name `work` and "Sign in with ChatGPT"
- **WHEN** the owner adds it
- **THEN** the page shows the address and the code, and when the sign-in ends well, `work` is in the list

#### Scenario: API key
- **GIVEN** the add form with the name `team` and an API key
- **WHEN** the owner adds it
- **THEN** `team` is in the list, and the key reached Codex only on stdin

#### Scenario: A failed sign-in
- **GIVEN** a sign-in that Codex ends with an error
- **WHEN** it ends
- **THEN** the page says it failed and no account is added

### Requirement: CON-64 The default Codex account and one chat's account
⚙︎ Settings SHALL set the default Codex account for new Codex chats only; no open chat SHALL move. Making a Codex account the default SHALL also make Codex the default engine, so it is the one default (CON-321).
A chat on Codex SHALL show its
Codex account beside its state, as a button that lists the Codex accounts; a pick SHALL switch only that chat, from its
next message, and SHALL NOT change the default Codex account. A chat SHALL reopen on the Codex account it last ran on.

#### Scenario: Default
- **GIVEN** the Codex accounts `pc` and `work`
- **WHEN** ⚙︎ Settings makes `work` the default Codex account
- **THEN** a new Codex chat runs on `work`, and an open Codex chat stays on its account

#### Scenario: One chat
- **GIVEN** a Codex chat on `work` and the default Codex account `work`
- **WHEN** the page switches the chat to `pc`
- **THEN** its next message runs on `pc`, and the default Codex account is still `work`

### Requirement: CON-65 Edit and remove a Codex account
Every Codex account but "This PC" SHALL have an edit button for its display name and note, and a remove button that
asks first. Removing SHALL delete only the account's own folder (its sign-in and the links), never the PC's Codex
files the links point to; chats on it go on on `pc`. The CLI has `codex-accounts edit NAME [--label T] [--note T]`,
`remove NAME` and `default NAME`. Every change is in the audit log.

#### Scenario: Remove keeps the PC's files
- **GIVEN** the Codex account `work`
- **WHEN** the owner removes it
- **THEN** its folder is gone, and the PC's Codex sessions are still there

### Requirement: CON-68 Session header and composer alignment
The console SHALL show the same app header, with its version, on every view; Settings SHALL be a navigation tab
(CON-154). The session header (CON-163) SHALL show a state dot without words (its state in the tooltip), and the gear
and ⋯ as icon buttons with tooltips; ⋯ holds New session, Archive and End. There SHALL be no Session details panel. The
model panel SHALL open above the message box, inside the screen.

#### Scenario: Narrow active chat
- **WHEN** a session is displayed on a narrow phone in Persian or English
- **THEN** its title and model can shorten to fit, and the message box's tools sit on one line under its text
- **AND** opening the model panel leaves the bar, chat and composer available without horizontal scrolling

#### Scenario: Session details and settings
- **WHEN** the owner points at the gear or ⋯
- **THEN** each shows its name as a tooltip and has it as its accessible label, with no visible text
- **AND** Settings stays in the navigation

### Requirement: CON-69 Independent account usage windows
The Claude account picker SHALL be small enough for a phone: each account SHALL be one compact row with a radio circle,
its name and its 5-hour and weekly limits side by side, each a thin bar with its percentage used and reset time. Missing
usage or reset data SHALL be labeled unavailable, independently for each window. The active account SHALL have a filled
radio circle, a highlighted border and an "Active" tag, and a tap anywhere on a row but its grip (CON-303) SHALL pick that account.

#### Scenario: The weekly quota is exhausted
- **GIVEN** one account has used zero percent of its 5-hour quota and one hundred percent of its weekly quota
- **WHEN** the owner opens the account picker
- **THEN** both percentages and reset times are visible with their respective window labels
- **AND** the app header shows both percentages, 5-hour first, as `0% · 100%`, never only one as an overall quota

#### Scenario: Which account is active
- **WHEN** the owner opens the account picker on a 320 px phone
- **THEN** only the active account is marked Active with a filled circle, and each account row is its name line and one usage line
- **AND** a tap on another row's usage bars picks that account

### Requirement: CON-19 The shell is on by default
The shell SHALL be on after install. ⚙︎ Settings SHALL have a switch that turns it off and on, and `console shell on|off` on the PC SHALL change it too; every change SHALL be audited. The page SHALL get 403 when it tries to change the public address. The shell SHALL never run as root, a new shell SHALL need a fresh login, and it SHALL be a real pseudo terminal with no Claude token in its environment.

#### Scenario: Off from Settings
- **WHEN** the owner turns the Shell switch off in ⚙︎ Settings
- **THEN** a new shell gets "the shell is off" and the switch turns it on again

#### Scenario: The public address from the page
- **WHEN** a console request tries to set the public address
- **THEN** it gets 403

### Requirement: CON-71 Terminal tabs
The Terminal tab SHALL have a tab bar above the terminal, like a Linux terminal: one tab per shell open on the PC (so a reload or another device shows the same tabs), the shown one marked, a × on each tab that closes its shell, and a + (CON-233) that opens a new shell in a new tab. A shell that ends SHALL close its tab; when the last tab closes, a new shell SHALL open. Shell names SHALL be checked. Hidden tabs' shells SHALL live on until no page watched any shell for `shell_idle` seconds.

#### Scenario: A new tab
- **GIVEN** the Terminal tab with one shell
- **WHEN** the owner presses +
- **THEN** a second tab opens and is shown, and the first shell still runs

#### Scenario: Closing a tab
- **WHEN** the owner presses × on a tab
- **THEN** its shell ends and the tab goes; the shell next to it is shown

#### Scenario: A bad name
- **WHEN** a page asks for the shell `../x`
- **THEN** it gets an error and no shell opens

#### Scenario: Idle shells
- **GIVEN** two shells and a page that shows only one of them
- **WHEN** `shell_idle` seconds pass
- **THEN** both still run; they close together only after no page watched any shell for `shell_idle` seconds

### Requirement: CON-72 A coloured icon for each project
Each project SHALL have an icon and a colour from the console's own fixed lists (line icons drawn in the page). The owner SHALL pick them in ⚙︎ Settings (a press on the project's icon opens a picker) or with `console projects icon NAME ICON [COLOR]`; a name outside the lists SHALL be refused. A project with no pick SHALL show the folder icon in a colour taken from its name. The icon SHALL come before the project's name everywhere the name is shown.

#### Scenario: Picking an icon
- **GIVEN** the project `Dalan` with no icon
- **WHEN** the owner presses its icon in ⚙︎ Settings, picks the monitor and green, and saves
- **THEN** the session cards, the chips, the + menu, the chat bar's badge and the memory chips of `Dalan` show a green monitor before its name

#### Scenario: From the command line
- **WHEN** the owner runs `console projects icon Dalan bot violet`
- **THEN** the page shows a violet bot before `Dalan`; `projects icon Dalan ghost` is refused and changes nothing

#### Scenario: No pick
- **GIVEN** two projects with no icon
- **THEN** each shows the folder icon, each in the colour its name gives, the same after a reload

### Requirement: CON-73 Token history
The console SHALL have a Token history page, opened from ⚙︎ Settings and the usage popover, that counts the tokens of every Claude transcript (subagents included) and Codex session on the PC by engine, model and local day, for the last 1, 7, 30 or 90 days, for all engines or one. Tokens SHALL be split into input, cache read, cache write and output. It SHALL show the total, sessions, each engine's share, a chart, a type bar and a table by model or day, store nothing and show no cost.

#### Scenario: Two engines
- **GIVEN** a Claude transcript with one answer written on two lines, and a Codex session with two `token_count` events where the second repeats the first
- **WHEN** the page asks for the last 7 days
- **THEN** the answer counts the Claude answer once and the Codex tokens once, each under its engine and model

#### Scenario: One engine
- **WHEN** the page asks for engine `codex`
- **THEN** only Codex models and Codex sessions are counted

#### Scenario: Read once
- **GIVEN** a transcript already read
- **WHEN** a line is added to it and the page asks again
- **THEN** only the new line is read, and its tokens are added

#### Scenario: Old work
- **GIVEN** an answer 40 days old
- **WHEN** the page asks for the last 30 days
- **THEN** it is not counted; for 90 days it is

#### Scenario: A wrong range
- **WHEN** the page asks for 5 days or an unknown engine
- **THEN** it gets 400

#### Scenario: From Settings
- **WHEN** the owner opens ⚙︎ Settings and presses Token history
- **THEN** the page shows the total, the chart and the table by model, in both languages and both themes

### Requirement: CON-74 Choose the models
⚙︎ Settings SHALL have a Models card with one part per engine (Claude, Local Ollama, Codex), a switch per engine and per model, Turn all off and on, custom models and a filter. It SHALL be kept on the PC. The pickers SHALL offer only engines and models that are on, and `default` always; at least one of Claude and Codex SHALL stay on. An open session SHALL keep its model.

#### Scenario: A model turned off
- **GIVEN** the owner turns off `haiku` for Claude
- **WHEN** the page reads the state
- **THEN** the Claude models no longer have `haiku`, the full list still has it, and it is listed as off

#### Scenario: Local models off
- **WHEN** the owner turns off the engine `ollama`
- **THEN** no `ollama:` model is in the Claude models

#### Scenario: Custom model
- **WHEN** the owner adds `claude-custom-1` to Claude
- **THEN** it is in the Claude models; a name that starts with `-` or has a space gets 400

#### Scenario: The last engine
- **GIVEN** Codex is off or not installed
- **WHEN** the owner turns off Claude
- **THEN** it gets 400 and Claude stays on

#### Scenario: Default stays
- **WHEN** the page turns off `default`
- **THEN** `default` is still in the models

#### Scenario: From Settings
- **WHEN** the owner opens ⚙︎ Settings → Models, filters, turns a model off and adds a custom one, in both languages and both themes
- **THEN** the Chat card's model picker shows only the models that are on, with the custom one, and nothing scrolls sideways

### Requirement: CON-75 One account menu for the app and for a chat
The console SHALL have one account menu for a chat, opened from the header's usage rings in the chat (CON-119); outside a
chat the header shows the app's default (CON-182). A chat's pick SHALL NOT change the app's default. Its rows SHALL be the
Claude accounts with their usage, in the owner's order (CON-303), then the Codex accounts (CON-271), and always last
the local models that are on, in their own order (CON-310); never `pc` (CON-302). The menu SHALL fit the screen.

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

### Requirement: CON-47 App settings live in Settings → App
The console's top bar SHALL NOT have a language or theme button. ⚙︎ Settings (CON-78) SHALL hold the page's own settings: the language in Language (CON-166), the tab names and the sessions outside the allowed folders in General, the theme in Appearance (CON-79). Each is kept on this device, and no other place repeats them.

#### Scenario: Change the language
- **GIVEN** the console in Persian
- **WHEN** the owner picks English in Settings → Language
- **THEN** the page is drawn again in English, left to right, and stays English after a reload

#### Scenario: Change the theme
- **WHEN** the owner picks Dark in Settings → Appearance
- **THEN** the page turns dark and stays dark after a reload

#### Scenario: A quiet top bar
- **WHEN** any view of the console is open
- **THEN** the top bar has the name, the usage and the settings button, and no language or theme button

### Requirement: CON-78 Settings is one list
⚙︎ Settings SHALL be one list, like a phone's, where nothing folds: the menu of CON-158, then Sign out (CON-80). A row
with › SHALL open its own page at `#settings/<page>` with a back button on a phone (beside the menu on a computer); the
browser's back SHALL come back to the list. A page's on/off settings SHALL change on that page itself. The default
account SHALL be picked in AI accounts and shown as that row's value.

#### Scenario: Find a setting
- **WHEN** the owner opens ⚙︎ Settings on a phone
- **THEN** the menu, General first, and Sign out are in one short list, and nothing is folded

#### Scenario: Open a page and come back
- **WHEN** the owner taps Models
- **THEN** the Models page opens with its title and a back button, at `#settings/models`
- **AND** the back button, or the browser's back, shows the list again

#### Scenario: Make an account the default
- **WHEN** the owner picks an account that is not the default in AI accounts
- **THEN** it becomes the default of new sessions and the AI accounts row shows its name

### Requirement: CON-79 Light, Dark or System theme
The theme SHALL be Light, Dark or System, three small pictures of the page in Appearance. System SHALL follow the
device and SHALL be the start value. The pick SHALL be kept on this device.

#### Scenario: System
- **GIVEN** the theme is Dark
- **WHEN** the owner picks System on a phone in light mode
- **THEN** the page turns light, and turns dark when the phone does

### Requirement: CON-80 Sign out
Settings SHALL end with Sign out. After a question it SHALL end the console's login cookie (`POST /api/logout`,
audited), remove what the page keeps on this device (its settings, drafts, the app's cache and service worker), and
SHALL go to Dalan's `/.dalan/logout`, which ends the passkey login, so the next visit needs the passkey again. Behind
another gateway (`auth proxy`), or with the local login (CON-471), it SHALL load the page again. Accounts, sessions and the memory SHALL stay on the PC.

#### Scenario: Sign out on a shared phone
- **WHEN** the owner taps Sign out and agrees
- **THEN** the console's cookie is gone, this device keeps no console data, and the next visit asks for the passkey

#### Scenario: Changed mind
- **WHEN** the owner taps Sign out and cancels
- **THEN** nothing changes

### Requirement: CON-81 Codex is found outside the service's PATH
When the `codex` setting and PATH have no Codex, the console SHALL look in the usual install folders (npm prefix,
`~/.npm-global/bin`, `~/.local/bin`, nvm, fnm, Volta, Bun, pnpm, Homebrew, `/usr/local/bin`, `/snap/bin`). A file
found there SHALL be saved as the `codex` setting and audited (`codex_found`). Every Codex process SHALL get that
file's folder first on its PATH, so `node` of the same install is found.

#### Scenario: Codex installed by npm with its own prefix
- **GIVEN** `codex` is only in `~/.npm-global/bin`, not on the console's PATH
- **WHEN** the owner opens the page
- **THEN** Codex is in the engine list, the path is saved and audited, and a Codex turn runs it with
  `~/.npm-global/bin` first on PATH

#### Scenario: The saved file is gone
- **GIVEN** the saved `codex` path no longer exists
- **WHEN** the page asks which engines there are
- **THEN** the console searches PATH and the install folders again

### Requirement: CON-84 Every system
The console SHALL run on Linux, macOS and Windows with the same commands: a terminal on a pty (Windows: ConPTY,
default shell PowerShell), `claude` and `codex` found on PATH with the system's own extensions (an npm `.cmd`
launcher runs the program it points to), and folders compared with the system's rules.

#### Scenario: Windows launcher
- **GIVEN** Windows, and `claude.cmd` on PATH that runs `node "%dp0%\node_modules\@anthropic-ai\claude-code\cli.js" %*`
- **WHEN** the console starts Claude
- **THEN** it runs `node` with that `cli.js` and the arguments, with no `cmd.exe` between

#### Scenario: Windows shell
- **GIVEN** Windows, with `pwsh` on PATH
- **WHEN** the owner opens a shell
- **THEN** it is `pwsh -NoLogo` on a ConPTY; without `pwsh` it is `powershell -NoLogo`

#### Scenario: Windows folders
- **GIVEN** Windows and a project folder `C:\Work\App`
- **THEN** `c:\work\app\src\a.cs` is inside it and `C:\Work\Apple` is not

### Requirement: CON-85 The agent proves itself
The agent SHALL make a random secret at each start of the console, keep it only in memory, give it to the console
only through its stdin (AGT-38), and add it as the header `X-Tunnel-Proof` to every request it forwards to its
console site (replacing one a visitor sent); it SHALL add it to no other site. With `auth dalan`, only a loopback
request with that header SHALL count as from the local agent, on every system. A console run by hand has no secret
and SHALL refuse every request.

#### Scenario: A visitor's own header
- **WHEN** a visitor sends `X-Tunnel-Proof: guess`
- **THEN** the console gets the agent's value, not `guess`

#### Scenario: Another program on the PC
- **WHEN** another program, also one of the same user, connects to the console's port with no header or a wrong one
- **THEN** it gets 401 "not from the local Dalan agent"

### Requirement: CON-86 A pasted token is cleaned before the check
When a Claude account is added, the console SHALL remove spaces, line breaks and invisible format marks (Unicode
category Cf, such as U+200B, U+200D, U+FEFF) from the token and turn Unicode dashes into `-`, before it checks the
`sk-ant-` format.

#### Scenario: Token copied on a phone
- **GIVEN** the pasted token starts with a zero-width joiner, wraps over two lines and has a non-breaking hyphen
- **WHEN** the owner adds the account
- **THEN** the account is saved and a Claude of it gets the clean token

### Requirement: CON-83 The app icon fits a mask
The console's manifest (the file and the one inside the page) SHALL list a "maskable" icon of its own, 512 by 512:
the console icon in the safe zone on a full square of the manifest's `background_color`, with no clear or white
pixels. No other icon SHALL be "maskable".

#### Scenario: Android splash screen
- **GIVEN** the console installed as an app on Android
- **WHEN** the owner opens it
- **THEN** the splash shows the console icon on the dark ground, with no white square around it

#### Scenario: The page's manifest
- **WHEN** the page is loaded
- **THEN** its manifest has exactly one "maskable" icon, a 512 PNG whose corner pixels are the manifest's `background_color`

### Requirement: CON-90 A local model gets a small prompt
A chat on a local model (`ollama:`) SHALL start Claude Code with `--bare`, so plugins, MCP servers, skills, hooks,
auto-memory and CLAUDE.md are not sent to the model. The console's `--settings` file (deny rules, the project's other
folders, the Ollama settings) and its appended system prompt SHALL still be passed. A chat on a Claude account SHALL
NOT get `--bare`.

#### Scenario: A local model
- **GIVEN** a chat on the account `pc`
- **WHEN** the owner picks the local model `ollama:fake-local` and sends a message
- **THEN** Claude Code starts with `--bare`, `--model fake-local`, `--settings` and `--append-system-prompt`
- **AND** the deny rules still stop a read of `/etc/passwd`

#### Scenario: A Claude account
- **WHEN** a chat on a Claude account sends a message
- **THEN** Claude Code starts without `--bare`

### Requirement: CON-95 A switch shows only what the console confirmed
A chat's account pick SHALL show as done only when the console's state confirms it; until then the header's rings SHALL
show a moving skeleton with the picked account. The console SHALL answer every pick at once with the chat's state.
With no answer in `switch_wait` seconds the page SHALL send it again once, then show an error and the account in use.
Only a person's pick SHALL switch a session's account.

#### Scenario: Confirmed
- **GIVEN** an idle chat on `pc`
- **WHEN** the owner picks `work` from the header's rings in the chat
- **THEN** the rings show a moving skeleton with `work` until the state says `work`, then "This session goes on with work"

#### Scenario: While Claude answers
- **GIVEN** a chat on `pc` while Claude answers
- **WHEN** the owner picks `work`
- **THEN** the console answers at once with the account `pc` and `next_account` `work`, and the page says it goes on with `work` after this answer

#### Scenario: Lost
- **GIVEN** a chat whose stream is dead though the page thinks it is open
- **WHEN** the owner picks `work` and nothing answers within `switch_wait` seconds
- **THEN** the page says the console did not answer, reconnects and sends the pick again
- **AND** when that is not answered either, it shows an error and the rings show `pc` again, never "switched"

### Requirement: CON-92 The console watches a session's pull requests
The console SHALL watch every GitHub pull request link (`https://github.com/OWNER/REPO/pull/N`) in a session's AI text
or tool result, at most `pr_watch_max` per session, with `gh pr view` every `pr_watch_interval` seconds, also with no
page open, for `pr_watch_hours` at most. A link `gh` cannot find at its first check SHALL be dropped. The list SHALL be kept in the store. A state SHALL be `pending`, `success`,
`failure`, `open` (no checks), `merged` or `closed`. `pr_watch` off SHALL stop it.

#### Scenario: A new pull request
- **GIVEN** a chat whose Claude prints `https://github.com/o/r/pull/7`
- **WHEN** `gh` says its checks still run
- **THEN** the chat gets a `prs` event with pull request 7 in state `pending`
- **AND** `/api/sessions` lists it under that session

#### Scenario: An old link
- **WHEN** Claude prints the link of a pull request that is already merged or closed
- **THEN** it is dropped at the first check and the session gets no message about it

#### Scenario: A failed check
- **WHEN** a check ends failed, cancelled or timed out
- **THEN** the state is `failure` and the check's name is in its failed list

#### Scenario: A link to no pull request
- **WHEN** Claude prints `https://github.com/o/r/pull/99` and `gh` answers that it cannot resolve it
- **THEN** it is dropped at the first check and shows no badge
- **AND** a pull request `gh` cannot read for another reason (no network) stays and is checked again

### Requirement: CON-93 A badge per pull request
The chat bar (after the title) and the session's card SHALL show one badge per watched pull request: `PR` and its
number with a line icon (CON-108): the icon and the border `--warn` for `pending`, `--ok` for `success`, `--danger` for
`failure`, `--brand` for `merged`, `--muted` otherwise. Its tooltip SHALL give the state and the failed checks (in the chat bar
also the title). A merged or closed one SHALL leave after `pr_watch_keep` seconds.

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

### Requirement: CON-94 The session is told when its pull request changes
The console SHALL send a session one `[Console PR watch]` message when its pull request becomes `success`, `failure`,
`merged` or `closed`: the number, repository, title, failed checks and what to do. A state SHALL be told once. A busy
session SHALL get it after its turn; a session with no open chat SHALL be opened again on its account and told. Every
Claude's system prompt SHALL say it need not wait for CI.

#### Scenario: CI fails while nobody looks
- **GIVEN** a watched pull request of a session with no open chat
- **WHEN** its check `build` fails
- **THEN** the console starts Claude with `--resume` of that session
- **AND** sends it `[Console PR watch] PR #7 (o/r) … CI failed: build …`

#### Scenario: Seen at the first check
- **WHEN** the first check already finds `success` or `failure`
- **THEN** that state is not told (the AI just saw it)

#### Scenario: CI runs again
- **GIVEN** a watched pull request whose `success` was seen or told
- **WHEN** its CI runs again (a push or a rerun) and passes
- **THEN** the session is told again that CI passed

#### Scenario: Merged
- **WHEN** the watched pull request is merged
- **THEN** the session is told once that it was merged
- **AND** its badge turns violet

#### Scenario: Busy elsewhere
- **GIVEN** the session is busy in a Claude on the PC, outside the console
- **THEN** it is told at a later check

### Requirement: CON-98 A limited account shows on its chat
When Claude says a chat's account hit its usage limit, the chat SHALL show it: its state dot in red on the chat and on
the Sessions page, and the title "Usage limit reached" with the reset time when known; in the split of CON-329 the limit
and its reset SHALL be on the chat's own pill instead of its title (CON-330). It SHALL clear at the reset time, on a new
message or on a switch of the account. Only a project's main session switches by itself (CON-420).

#### Scenario: Limit hit
- **GIVEN** a chat on `pc`
- **WHEN** Claude answers with a rejected rate limit that resets at 14:30
- **THEN** the chat's dot is red and the title says "Usage limit reached · resets 14:30"
- **AND** the session's card on the Sessions page says the same in red

#### Scenario: Reset passed
- **GIVEN** a limited chat whose reset time has passed
- **WHEN** the page or the Sessions list reads its state
- **THEN** it shows the normal dot and no limit note

### Requirement: CON-97 A session keeps its own engine
The console SHALL reopen a session on the engine it last ran on, whatever the page sends; a never switched session SHALL
run on Claude. A chat's engine pick SHALL never change the default of new sessions. A Codex chat's account menu SHALL
list the Claude accounts under "Back to Claude" to bring the chat back.

#### Scenario: Another session after a Codex chat
- **GIVEN** a session switched to Codex, and another one never switched
- **WHEN** the page opens the other one while it still shows Codex
- **THEN** it opens on Claude with the default model and effort
- **AND** the first one reopens on Codex until it is switched back

#### Scenario: Back to Claude from the account menu
- **GIVEN** an idle Codex chat and a Claude account `work`
- **WHEN** the owner opens the chat's account menu and taps `work` under "Back to Claude"
- **THEN** the chat goes on with Claude on `work`, and new sessions still start on the app's default

### Requirement: CON-99 A compact shows in the chat
When Claude compacts a chat (`/compact` or by itself), the chat SHALL show "Compacting the chat…" while it works, then
one line with the tokens before and after and whether it was manual or automatic, and the context meter SHALL take the
new size. A reopened chat SHALL show the same line from its transcript and SHALL NOT show the summary as a message.

#### Scenario: Manual compact
- **GIVEN** an open chat of 49k tokens
- **WHEN** the owner sends `/compact` and Claude ends it at 5k
- **THEN** the chat shows "Compacting the chat…", then "Chat compacted: 49k → 5k tokens (manual)"
- **AND** the context meter shows 5k

#### Scenario: Reopened
- **GIVEN** a session compacted earlier
- **WHEN** the owner opens it again
- **THEN** the compact line is in its place and the summary text is not a message

### Requirement: CON-100 The console compacts while the cache is warm
The console SHALL send `/compact` to an idle Claude chat with at least `compact_min_tokens` of context when its account
gets its first limit warning (while the cache is warm), after `compact_idle` seconds without use, or before a manual
account switch when the old account is not full. One chat at a time; a chat is compacted again only after a new turn.

#### Scenario: Idle
- **GIVEN** an open chat of 60k tokens and `compact_idle` 1500 seconds
- **WHEN** nobody sends it anything for 25 minutes
- **THEN** the console compacts it and the chat says "Chat compacted … (auto: idle)"

#### Scenario: Before a switch
- **GIVEN** an open chat of 60k tokens on account a
- **WHEN** the owner switches it to account b
- **THEN** the console compacts it on a first, then goes on with it on b

#### Scenario: Small or off
- **GIVEN** a chat of 10k tokens, or `compact_auto` off
- **WHEN** any of these times comes
- **THEN** the console does not compact it

### Requirement: CON-101 A chat moves to another account as plain text
A switch of a chat's account SHALL carry the chat as plain text to a new session on the new account when
`switch_carry` is `text`, or `auto` with the old account full: user messages, Claude's replies, one line per tool call,
no tool output, at most `carry_max_chars` (its end). Both sessions SHALL show as one thread.

#### Scenario: Full account
- **GIVEN** a chat whose account hit its limit, and `switch_carry` auto
- **WHEN** the owner switches it to account b
- **THEN** a new session starts on b with the chat as text and no tool output, and goes on with the cut turn
- **AND** the chat shows one line "Moved to b as text" and keeps its earlier messages above it

#### Scenario: One thread
- **GIVEN** a chat carried to a new session
- **WHEN** the owner opens the Sessions page or the new session
- **THEN** only the new session is listed, and its chat shows the old messages, the move line, then the new ones

### Requirement: CON-102 Settings suggest and install token-saving plugins
Settings SHALL have a Plugins page listing codebase-memory, RTK and caveman (from the `plugins` setting), each as
installed or not, with an Install button that runs the plugin's own installer from its GitHub, shows its progress and
why it failed (CON-118). The Plugins row SHALL show how many are missing. Nothing installs without a click.

#### Scenario: Missing plugin
- **GIVEN** RTK is not on the PC
- **WHEN** the owner opens Settings
- **THEN** the Plugins row shows 1 missing, and its page shows RTK with Install
- **WHEN** the owner taps Install and the installer ends well
- **THEN** RTK shows as installed

### Requirement: CON-103 A project turns on OpenSpec and RTK with one button
Each tool of a project (the `project_tools` setting) SHALL be a toggle in its first folder. Turning it on SHALL first
get the tool's latest version, then turn it on there. Turning it off SHALL change only that project and SHALL NOT remove
what the project wrote (`openspec/`). A tool SHALL show on when the folder has it, and why (CON-118) when a command
fails.

#### Scenario: Spec-driven project
- **GIVEN** project x whose folder has no OpenSpec skills
- **WHEN** the owner taps OpenSpec on x
- **THEN** `openspec init --tools claude --scope project` runs in its first folder and OpenSpec shows on

#### Scenario: RTK off
- **GIVEN** project x whose CLAUDE.md has the RTK block
- **WHEN** the owner taps RTK on x
- **THEN** the block and the `@RTK.md` line are cut from CLAUDE.md, `RTK.md` is removed, the rest stays, and RTK shows off

#### Scenario: OpenSpec off
- **GIVEN** project x with OpenSpec on and an `openspec/` folder
- **WHEN** the owner taps OpenSpec on x
- **THEN** only its Claude skills and commands are removed, `openspec/` stays, and OpenSpec shows off

### Requirement: CON-105 The memory in folders
⚙︎ Settings → Memory SHALL show a folder for all projects first, then one folder per project that has rules, each with
its icon, name, number of rules and a download button. A folder SHALL open and close; open, it SHALL show each rule in
full with Edit and Remove (CON-164). The folder for all projects and the project open now SHALL start open; a save
SHALL keep open what was open.

#### Scenario: Folders
- **GIVEN** a rule for all projects and two for ArcaneBot
- **WHEN** the owner opens ⚙︎ Settings → Memory
- **THEN** "All projects" is open with its rule, and "ArcaneBot" is closed with the number 2 and opens to both rules

### Requirement: CON-106 Export the memory
⚙︎ Settings → Memory SHALL have **Export all**, which downloads every rule as one Markdown file (a heading per folder, a
list item per rule), and each folder with rules SHALL have a download button that downloads only that folder's rules.

#### Scenario: Export one project
- **WHEN** the owner taps the download button of the ArcaneBot folder
- **THEN** a file `memory-ArcaneBot-<date>.md` downloads with the ArcaneBot rules and no rule of another folder

### Requirement: CON-96 Add a device from the console's Settings
The console's Settings → Devices SHALL have "Add a device", which runs the device flows of CON-167 inside the console
with Dalan's own calls (SITE-61, SITE-62), and "Other ways" with `dalan passkey link`.

#### Scenario: The desktop
- **WHEN** the owner adds a phone in Settings → Devices on the computer
- **THEN** the QR shows in the console, and the phone that scans it makes its passkey

### Requirement: CON-113 A sent message stays in the box until the console has it
Each message sent from the page SHALL carry an id, and an `ack` event SHALL say whether it was taken. One id SHALL be
taken only once, also on another connection, after the chat closed and after a restart (the last `sends_kept` ids). The
page SHALL keep the text and photos in the box, send waiting, until a taken ack, and resend once on a fresh stream after
`send_wait` seconds with no ack. A "not sent" error SHALL be an error toast, never a line in a main chat or thread, for
Claude and Codex.

#### Scenario: No ack at all
- **GIVEN** a message sent and resent with no ack
- **THEN** the text stays in the box, an error toast says it was not sent, and the chat has no new line

#### Scenario: The stream is half dead
- **GIVEN** a stream that looks open but drops what the page sends
- **WHEN** the owner sends "hello"
- **THEN** "hello" stays in the box and the send button waits; after `send_wait` seconds the page reconnects and sends
  it again; when it is taken the box is cleared

#### Scenario: The same message twice
- **WHEN** the console gets the message id `m1` twice, also after its chat closed or the console restarted in between
- **THEN** the AI gets it once, and both get an ack that it was taken

#### Scenario: Refused
- **WHEN** the owner sends a message with a photo that has expired
- **THEN** the ack says it was not taken, an error toast says why, and the text stays in the box

#### Scenario: The page closed before the ack
- **GIVEN** a message sent with no ack yet
- **WHEN** the owner reloads the page and opens the session
- **THEN** the text is back in the box, unless the console says it took that id; an older message with the same text
  changes nothing

### Requirement: CON-114 Messages show when they were sent
The console SHALL give the time (`at`, Unix seconds) of each user message, answer and end of a turn, live and in the
history. The page SHALL show a muted centered day line (Today, Yesterday, the weekday within a week, else the date) above
the first message of each day, and each turn's heading SHALL show its hour (CON-186). Digits and calendar SHALL follow
the page language.

#### Scenario: Line text and tooltip
- **WHEN** a message with a time is shown
- **THEN** its day line says Today for today, the weekday within a week, else the date; the message has its full date and
  time in a tooltip, and the ✓ line of a finished turn ends with its hour

#### Scenario: History
- **GIVEN** a session whose first message was sent on Thursday at 01:30, an answer at 01:31 and a message at 09:00
- **WHEN** the English page opens it on a later week day
- **THEN** one line "Thursday" is above the first message, and the headings say 01:30, 01:31 and 09:00

#### Scenario: Persian
- **WHEN** the Persian page shows a message of today at 14:05
- **THEN** its day line says «امروز» and its heading "۱۴:۰۵"

### Requirement: CON-115 codebase-memory indexes a project again after work
When codebase-memory is installed and `reindex` is on, after a turn that used a tool able to change files the
console SHALL run `codebase-memory-mcp cli index_repository` on each folder of the turn's project in the background,
`reindex_delay` seconds after the last such turn, one run at a time per project. A project in `reindex_off` (its
codebase-memory toggle) SHALL NOT be indexed.

#### Scenario: A turn edits files
- **GIVEN** codebase-memory is installed and project x is not in `reindex_off`
- **WHEN** a turn in x runs Bash and ends
- **THEN** after `reindex_delay` seconds the console runs `index_repository` with x's folder

#### Scenario: Turned off
- **GIVEN** the owner turned codebase-memory off on x
- **WHEN** a turn in x edits files
- **THEN** nothing is indexed

### Requirement: CON-116 Claude plugins per project
A project tool with a `plugin` id SHALL turn on in the project's first folder with `claude plugin install`, `update`
and `enable`, each `--scope local`: downloaded once for the PC, its latest version on each turn-on. It SHALL turn off
with `claude plugin disable <id> --scope local`, and show on by the folder's `enabledPlugins`. The defaults SHALL
offer frontend-design, playwright, code-review, pr-review-toolkit, feature-dev, security-guidance, code-simplifier
and context7.

#### Scenario: A design plugin on one project
- **GIVEN** frontend-design is off on project x
- **WHEN** the owner taps it
- **THEN** it is installed or updated, enabled only in x's `.claude/settings.local.json`, and shows on

### Requirement: CON-117 Many plugins fit on a phone's project card
The project card SHALL show one folded row "Plugins · N of M on". Opened, it SHALL show the tools as small toggle
chips in two columns, grouped as Design and Code, each green with ✓ when on and grey when off, busy while its job
runs, with why it failed (CON-118) under the grid. The page SHALL NOT scroll sideways at 390 px.

#### Scenario: Ten plugins on a phone
- **GIVEN** a project with eleven tools, three on
- **WHEN** the owner opens Settings → Projects on a phone
- **THEN** the card shows "Plugins · 3 of 11 on", and a tap shows the chips in two columns without a sideways scroll

### Requirement: CON-119 The header account follows the page
The header's usage rings SHALL show the page's account: in a chat or thread, that chat's own (or its Codex account or
local model), name and usage in the tooltip; elsewhere the default. In a chat a tap SHALL open that chat's account menu
(CON-75), the current one Active, and a pick SHALL switch only that chat; elsewhere the default's usage panel (CON-182).
The chat header SHALL have no account button, except in the split of CON-329.

#### Scenario: In a chat
- **GIVEN** the default account is `work` and an open chat runs on `pc`
- **WHEN** the owner taps the header's rings in the chat
- **THEN** the rings show `pc`'s usage and its menu marks `pc` Active, and a pick of `work` there switches only that chat
- **AND** on the sessions list the rings show `work` and open its usage panel

#### Scenario: On a phone
- **GIVEN** a chat on a 320 px wide phone
- **WHEN** the owner looks at the chat header
- **THEN** there is no account button on its grey line, and the header's rings are inside the screen

### Requirement: CON-120 A model picker in the chat bar
The message box SHALL show the model of the chat (or thread, or the new one being drafted) as a button with a short
name (`claude-opus-5-5` as `Opus 5.5`) and a chevron (CON-163). It SHALL open a menu of the models that are on for the
chat's engine. A pick SHALL change only that chat and SHALL apply from its next message, after the answer running now;
other chats and new sessions SHALL NOT change.

#### Scenario: A stronger model for one chat
- **GIVEN** an open Claude chat on `sonnet`
- **WHEN** the owner picks `claude-opus-5-5` in the message box
- **THEN** the button shows `Opus 5.5` and the chat's next message runs with `--model claude-opus-5-5`
- **AND** a new session still starts on the engine's strong model (CON-419)

### Requirement: CON-121 Defaults for the main session and for threads
⚙︎ Settings → Models SHALL have two parts, Main chat defaults (the permissions of new sessions) and Child threads (the
`threads` switch, engine and permissions: `thread_engine`, `thread_mode`). There SHALL be no default model or effort for
sessions or threads: the owner picks a session's model in its chat, and a thread's model and effort come from the task router (CON-375). Both parts SHALL be kept on the PC (CON-142). A chat or thread changes its own model from its bar
(CON-120).

#### Scenario: Sonnet talks, Opus works
- **GIVEN** the owner picks `claude-sonnet-5-5` in the main chat
- **WHEN** it hands a task with `"model": "claude-opus-5-5"`
- **THEN** the session runs with `--model claude-sonnet-5-5` and the thread with `--model claude-opus-5-5`

#### Scenario: The thread takes the main chat's model
- **GIVEN** the owner picks `claude-sonnet-5-5` in a project's main chat
- **WHEN** it hands a task to a thread without a model and without a task spec
- **THEN** the thread does not take `claude-sonnet-5-5` by itself: the router applies the `route_missing` policy (CON-401)

### Requirement: CON-122 The main session hands tasks to threads
A Claude chat of a project that is not a thread SHALL be told it is the orchestrator (a general chat never is, CON-181): it talks, and hands each
real task to a thread by a line `[[console:thread]] {"title": "...", "task": "..."}`. The console SHALL take the line
out and start a new session in the chat's folder, on its account and the thread defaults, the task its first message.
A task with the title of a thread of the same chat SHALL go to that thread.

#### Scenario: A new thread
- **GIVEN** an open chat in project `work`
- **WHEN** its answer has `[[console:thread]] {"title": "Fix login", "task": "fix the login page"}`
- **THEN** the reply is shown without the line, and a new session starts in the same folder with the task
- **AND** the thread is listed under the chat with the title `Fix login`

#### Scenario: A chat-like task stays with the main session
- **GIVEN** the project's main session
- **THEN** its system prompt tells it to hand edits, builds, tests and long research to threads and watch them
- **AND** to do a task the owner does with it step by step in the chat itself (for example: open Kafka and check that the message arrives)

#### Scenario: The same thread
- **GIVEN** the chat has the thread `Fix login`
- **WHEN** a later answer hands a task titled `Fix login`
- **THEN** the task goes to that thread and no new session starts

#### Scenario: Off
- **GIVEN** `threads` is off
- **THEN** the system prompt still has the orchestrator rule, the marker starts a thread, and threads run one by one (CON-232)

#### Scenario: A general chat
- **GIVEN** a general chat of the Chat tab
- **THEN** its system prompt has no orchestrator rule and the marker starts nothing

### Requirement: CON-123 Thread cards and the main session told
The main chat SHALL show its threads as reference cards under the messages that name them (CON-148): its state icon,
title and state, updated live. A tap SHALL open the thread as a chat; inside a thread a "Main session" button SHALL go
back to the main chat. When a thread's task ends a turn, the main session SHALL be told in a console message (CON-94) that the
thread is done (CON-478), waits (CON-479) or has a question, with its last reply in short and the queue (CON-147).

#### Scenario: Done
- **GIVEN** a thread started by the chat
- **WHEN** the thread's turn ends and says it is done
- **THEN** its cards say done, and the chat gets a console message with the thread's title and its last reply

#### Scenario: Back
- **WHEN** the owner taps the card and then "Main session"
- **THEN** the thread opens as a chat, then the main chat opens again

### Requirement: CON-124 The threads list
While a main chat that has threads is open, the chip above the message box SHALL show while it has any thread, with
the number of its threads at work (CON-247); inside a thread it SHALL NOT show (CON-149). It SHALL open a list of all
the main chat's threads with their state; a tap opens one. `GET /api/threads?sid=` SHALL return them: id, title, task,
state, last reply in short.

#### Scenario: Two threads
- **GIVEN** a chat with a working thread and a done thread
- **WHEN** the owner taps the threads chip
- **THEN** both are listed with their states, and the chip shows 1

### Requirement: CON-125 A thread is a worker
A thread SHALL be told in its first message that it is a thread of the main session, its task, and that it ends its
reply with `[[console:question]]` on its own last line when it needs the owner's answer. The console SHALL take the
marker out and set the thread's state to "has a question". A thread SHALL get no orchestrator rule. A thread SHALL NOT
be listed as a session; it is reached from its main session (CON-123, CON-124, CON-126).

#### Scenario: A question
- **WHEN** a thread's reply ends with `[[console:question]]`
- **THEN** the reply is shown without it, the thread's state is "has a question", and the main session is told its question

### Requirement: CON-126 Threads inside their session
The Sessions tab SHALL list sessions only. A session with threads SHALL have a Threads icon button with their number,
sized like Archive and just before it, that opens a sheet of its threads with their state; a tap opens one.

#### Scenario: A session with two threads
- **GIVEN** a main session with two threads, one working
- **WHEN** the Sessions tab is shown
- **THEN** only the main session has a card, with a Threads button showing 2 just before Archive
- **AND** the button opens a sheet with both threads, and a tap on one opens it

#### Scenario: Home
- **GIVEN** an idle main session whose thread is working
- **WHEN** the home is shown
- **THEN** it lists no session: it is an empty new chat (CON-191), and the thread has no card anywhere but its sheet

### Requirement: CON-127 Alignment in the console
The console SHALL follow docs/UI.md "Alignment": rows of one list share both edges; icon buttons of one group (a
card's actions, a header, a list head) have one size and one centre line and equal gaps; a row's actions sit at the
same distance from the row's end; RTL is the mirror of LTR. A browser test SHALL measure the header, the sessions list,
the home list and the thread sheet in both languages and fail on a misalignment over 1 px.

#### Scenario: A misaligned button
- **GIVEN** a header icon button 2 px lower than the others
- **WHEN** the alignment test runs
- **THEN** it fails and names the button

### Requirement: CON-45 Add and edit an account's name and note
Adding an account SHALL take its name (the id), a display name, a note and the token. Every account but "This PC" SHALL have an edit button for its display name and note (never the id or the token); `console accounts edit NAME [--label TEXT] [--note TEXT]` does the same, and every change is in the audit log. The add and edit forms SHALL stay open, with what was typed, when the usage refresh redraws the card or the focus leaves a field.

#### Scenario: Add with a display name
- **GIVEN** the owner adds `work` with the display name "Work Max" and a note
- **WHEN** the account is saved
- **THEN** the list and the chat bar show "Work Max", and the note is under it

#### Scenario: Edit
- **GIVEN** the account `work`
- **WHEN** the owner edits its display name and note
- **THEN** the new texts are shown and the token is unchanged

#### Scenario: The form stays
- **GIVEN** the Add account form is open with text typed in it
- **WHEN** the usage refresh redraws the card, or the focus leaves a field
- **THEN** the form is still open and keeps its text

### Requirement: CON-87 A switch shows no false error
The console SHALL NOT send an "exit" event for a Claude process it stops on purpose (a switch of engine, model, effort,
mode or account, or a memory change); only a process that ends by itself does, with its own error lines.
A switch refused because Claude is answering SHALL send the chat's state again, so the picker shows the real setup.

#### Scenario: Local model to Claude
- **GIVEN** a chat whose Claude process runs after a turn
- **WHEN** the owner switches the model or engine
- **THEN** the page gets the new state and no "exit" event

### Requirement: CON-128 The app that made a session
The console SHALL give every listed session a `source`: `app:<Name>` for a request of the AI Gateway, from its
`source` made readable; else `console` when the console made it (CON-110); else `app:<Name>` when its `claude` was
seen under another program, recorded once; else from the transcript's `entrypoint` (`cli`, `desktop`, `vscode`) or
Codex's `originator` (`codex`, `vscode`); else `other`. A source SHALL never be guessed from title, folder or prompt.

#### Scenario: How the app is seen
- **GIVEN** a running `claude` with `~/.claude/sessions/<pid>.json`
- **THEN** its parent processes are read up to the first terminal or `systemd`; shells, `env` and `timeout` are skipped; the topmost program left names the app, made readable (`arcane-bot` → `ArcaneBot`)

#### Scenario: Codex
- **GIVEN** a Codex session file
- **THEN** it is `console` when it is a thread the console drove, `codex` for `codex-tui` or `codex_cli_rs`, `vscode` for `codex_vscode`, else `other`

#### Scenario: A bot's headless session
- **GIVEN** a program `my-bot` that runs `claude -p` for session S
- **WHEN** the console lists the sessions while it runs, and again after it ended
- **THEN** S has source `app:MyBot` both times

#### Scenario: Claude Code in a terminal
- **GIVEN** a transcript whose lines say `"entrypoint":"cli"`, never seen running
- **THEN** its source is `cli`

#### Scenario: Unknown
- **GIVEN** a headless transcript (`sdk-cli`) never seen running and not made by the console
- **THEN** its source is `other`

#### Scenario: Made here
- **WHEN** the console starts a session that is not a request of the AI Gateway
- **THEN** its source is `console`, whatever ran it

#### Scenario: Asked through the AI Gateway
- **WHEN** a request with the source `arcane-bot` runs, on Claude or Codex
- **THEN** its session has the source `app:ArcaneBot`, also after a restart, and the token history counts it there

### Requirement: CON-130 The turn line of any session
Opening a session SHALL show, after each finished turn, one muted line like a live turn's: ✓, the turn's time (from its first message to its last answer), its tokens (input, cache and output of each answer counted once) and its cost when Claude Code wrote a `cost-state` in that turn, then the hour. This SHALL be the same for sessions made by the console and elsewhere. A turn still running gets no line. The live line SHALL show the turn's tokens too.

#### Scenario: An external session
- **GIVEN** a transcript made by another app with two turns and a `cost-state` of $0.50 after the second
- **WHEN** the owner opens it
- **THEN** two turn lines show; the second ends with the time, its tokens and `$0.500`

### Requirement: CON-131 Token history by app
Token history SHALL split the tokens by source (CON-128) as well as by engine: the answer SHALL have `sources` (each source's tokens and sessions) and SHALL take `source=all` or one source to count that source only (400 for a malformed one). The page SHALL have a source picker (All and each source found) and a "By app" list with each source's tokens and share. A transcript SHALL be counted once, under one source.

#### Scenario: Compare apps
- **GIVEN** a console session and an ArcaneBot session with tokens today
- **WHEN** the page asks for 7 days
- **THEN** `sources` has `console` and `app:ArcaneBot` with their own tokens, and their sum is the total

#### Scenario: One app
- **WHEN** the page asks for `source=app:ArcaneBot`
- **THEN** only the ArcaneBot session's tokens are counted

### Requirement: CON-132 The model's questions
When Claude asks through its `AskUserQuestion` tool, the console SHALL NOT show Allow and Deny. It SHALL show a question card and open a question form in a `dialog.modal`; Send SHALL allow the tool with `updatedInput` = the questions plus `answers`, and Cancel SHALL deny it with a message that the owner did not answer.

#### Scenario: The form
- **GIVEN** a question (1 to 4, each with a header, 2 to 4 options with a label and a description, and `multiSelect`)
- **THEN** the form shows per question its header as a chip, the question, the options (radio, or check boxes when many) each with its description, and Other with a text box; Send is off until every question has an answer
- **AND** Esc closes the form and keeps the question; the card opens it again; a page that opens later sees it again

#### Scenario: One answer and many
- **GIVEN** Claude asks "Which colour?" (one) and "Which sizes?" (many)
- **WHEN** the owner picks "Green", then "S" and "M", and presses Send
- **THEN** Claude's tool is allowed with `answers` `{"Which colour?": "Green", "Which sizes?": "S, M"}` and the card says it was answered

#### Scenario: Other
- **WHEN** the owner picks Other and types "Teal"
- **THEN** the answer of that question is "Teal"

#### Scenario: Cancel
- **WHEN** the owner presses Cancel
- **THEN** the tool is denied with a message that the owner did not answer, and the card says so

#### Scenario: Only real answers
- **WHEN** a page sends answers for a question Claude did not ask, or an empty answer
- **THEN** the console drops that answer, and Send stays disabled on the page until every question has an answer

#### Scenario: The tool's card in words
- **GIVEN** the chat shows the `AskUserQuestion` tool card
- **THEN** it shows each question (header, question, option labels) in its own reading direction, never the raw JSON
- **AND** after its result each question with the chosen answer, or "Closed without an answer" when Claude got none

#### Scenario: Codex
- **GIVEN** a Codex turn (`codex exec`)
- **THEN** there is no question to show: Codex does not ask the owner during a turn

### Requirement: CON-133 A session and a thread keep their own model
A session or thread SHALL reopen on the model it last ran on or was set to (its own pick, a thread's routed model),
never on the model the page shows, until the owner changes it in its bar (CON-120) or CON-420 moves it. The chat's
model chip SHALL show the model Claude reports it runs when no strong model is known (CON-419: the console then passes
no `--model`).

#### Scenario: Sonnet stays
- **GIVEN** a session set to `claude-sonnet-5-5`
- **WHEN** it is closed and the owner opens it again while the page shows another model
- **THEN** it runs with `--model claude-sonnet-5-5` and its chip shows `Sonnet 5.5`

#### Scenario: A thread of one turn
- **GIVEN** a thread that started on the thread model `claude-opus-5-5` and answered once
- **WHEN** the owner opens it from its card
- **THEN** it runs on `claude-opus-5-5`

#### Scenario: The real model
- **GIVEN** a chat with no strong model known for its engine
- **WHEN** Claude starts and says it runs `claude-opus-5-5`
- **THEN** the chip shows `Opus 5.5`

### Requirement: CON-134 A working thread keeps the console busy
The console SHALL NOT be idle (CON-67) while a thread starts, works or waits for a permission, whatever its engine and
whether or not it has a session id yet, even when its main session only waits for it. GET /api/state SHALL say in
`working` what works now ("" when nothing).

#### Scenario: The main session waits
- **GIVEN** a main session that handed a task to a thread and ended its turn
- **WHEN** a downloaded update waits for an idle console
- **THEN** the console does not restart until the thread is done and its main session has heard it

### Requirement: CON-135 Compact and carry keep the threads
An open chat nobody watches SHALL close `IdleClose` (30 minutes) after the later of its last turn and its last look, so a
thread's big context gets its idle compact (CON-100). A `/compact` the console or the owner sends to a main session with
threads SHALL tell Claude to keep every thread in its summary (title, state, the start of its result). A main session
carried to a new session (CON-101) SHALL list its threads in the carried text and keep them: they become the new session's.

#### Scenario: A thread is compacted
- **GIVEN** a thread of 60k tokens that finished its task 25 minutes ago, unwatched
- **THEN** the console compacts it, and it is still open

#### Scenario: The summary keeps the threads
- **GIVEN** a main session with the thread `Fix login`, done
- **WHEN** it is compacted
- **THEN** the `/compact` it gets names `"Fix login" (done)` and says to keep the threads

#### Scenario: Carried with its threads
- **GIVEN** that main session
- **WHEN** it is carried to another account as text
- **THEN** the text lists its threads, and the new session's threads are `Fix login`

### Requirement: CON-136 A session's title is set once
A session's title SHALL be set once, when it starts: Claude Code's first title of it, else the console's one short
title from its first message. A compact, an account switch, a carry (CON-101), a thread, a model change, a resume or a
new session id SHALL NOT change it. Only `/rename <name>` typed in the chat SHALL change it: the console writes Claude
Code's own `custom-title` line, sends nothing to the AI and shows the new title at once.

#### Scenario: Carried after a limit
- **GIVEN** a session titled "Fix the login page"
- **WHEN** its account hits the limit and the chat is carried to another account as text
- **THEN** the session is listed once, still as "Fix the login page"

#### Scenario: Rename
- **GIVEN** an open chat
- **WHEN** the owner sends `/rename Login work`
- **THEN** the title becomes "Login work" on the chat and the Sessions page, and nothing is sent to Claude

### Requirement: CON-137 A carried session is one session
After any number of moves (CON-101), a session SHALL keep its first title (CON-136) and full history (CON-601).
Opening any old ID or sending it a console message, including a thread report or new task, SHALL reach the newest ID.
Missing transcripts SHALL be skipped and loops SHALL stop safely. Opening a long chain SHALL read only the newest page (CON-602).

#### Scenario: A report after a carry
- **GIVEN** a main session carried to a new id, its chat closed
- **WHEN** its thread ends and the console tells the main session
- **THEN** the newest id is opened and told, not the old one

#### Scenario: More than ten moves
- **GIVEN** a chat that moved thirteen times between two accounts
- **WHEN** it is opened by its first id, by one in the middle or by its newest, also after a restart of the console
- **THEN** each opens the newest session, and its pages joined are every message from the first one, once and in order

#### Scenario: A transcript in the middle is gone
- **WHEN** Claude Code removed the old transcript of one session of the chain
- **THEN** the first id still leads to the newest, and the rest of the history is there

### Requirement: CON-138 A limit or error notice is not chat content
A usage-limit or API error message from Claude (Claude Code's `<synthetic>` message, `isApiErrorMessage`) SHALL be a
notice: the chat and its history show it as one note, red until reset (CON-573), never as a reply. It SHALL NOT be a turn's reply, a
thread's result, a part of a carried text (CON-101) or of the other engine's context. A console `/compact` SHALL tell
Claude to leave such notices out of its summary. A limit notice SHALL mark the chat limited (CON-98).

#### Scenario: Limit hit
- **GIVEN** a chat
- **WHEN** Claude says "You've hit your 5-hour limit · resets 10:10pm (Asia/Tehran)"
- **THEN** the chat shows it as a red note, and the chat is limited
- **AND** a carry of the chat to another account leaves the text out

### Requirement: CON-139 A thread stopped by the limit says so
A Claude or Codex thread whose turn ends on a usage limit SHALL be `limited` with the reset when known. Its card SHALL show the limit. Its parent SHALL receive the short report of CON-327 with the worker's engine and account, even across engines. Other errors SHALL send a short failure reason even without a reply. Only genuine reply text may accompany it. Raw errors and quota notices SHALL stay out of reports, compacts and carries (CON-138).

#### Scenario: Thread limit
- **GIVEN** a thread working on an account
- **WHEN** the account hits its limit
- **THEN** its card says "Usage limit · resets 14:30"
- **AND** the main session gets no message with the limit text, only the line of CON-327

#### Scenario: Codex worker under Claude
- **WHEN** a Codex worker sends an error and turn failure for the same usage limit
- **THEN** its Claude parent hears once which Codex account paused and when it resets, or that the time is unknown
- **AND** the queue lists the task as limited and keeps it for continuation

### Requirement: CON-140 A thread's card shows its real state
A thread SHALL be working while any chat of its session runs a turn, also one opened later for a new task, a tap or a
reopen. Each new run SHALL send its card as working; a thread's chat that closes SHALL send its card at once (stopped
mid-turn, else its last state). The card, the threads list and the header count SHALL show this state live.

#### Scenario: A new task after the thread ended
- **GIVEN** a thread that is done and whose chat was closed
- **WHEN** the main session hands it a new task with the same title
- **THEN** its card and the threads list say working while it runs, never stopped, then done

#### Scenario: Stopped mid-turn
- **GIVEN** a working thread
- **WHEN** its chat is closed
- **THEN** its card says stopped at once

### Requirement: CON-141 A model picked while answering is the session's at once
A model the owner picks while the session answers (CON-104) SHALL be recorded as the session's own model (CON-133) at
once, not only at its next message. A close, a console restart or an update before that message, or a message sent
while it answers, SHALL NOT bring the session back to its old model or to the page's default.

#### Scenario: Closed before the next message
- **GIVEN** a session that answers on the default model
- **WHEN** the owner picks `claude-sonnet-5-5`, sends a message mid-answer, and the chat closes before the next message
- **THEN** it reopens with `--model claude-sonnet-5-5`, while the page shows the app's default

### Requirement: CON-142 Every default model is kept on the PC
The main session's defaults (`main_engine`, `main_mode`, a local model in `main_model_claude` and `main_model_cloud`, where
`default` means none) SHALL be settings on the PC, returned as `main_defaults`. A model or effort picked for a new chat
SHALL be its own. Old defaults (`main_model_codex`, `main_effort_*`, `thread_model`, `thread_effort`, a project's
`main_model`, `thread_model`) SHALL be dropped. A save of other settings SHALL NOT change the defaults.

#### Scenario: Reload and restart
- **GIVEN** the owner sets the main permissions to plan
- **WHEN** the page reloads on another device, or the console restarts
- **THEN** the permissions are still plan, and `main_defaults` holds no effort and no cloud model but `default`

#### Scenario: Other settings
- **GIVEN** the main permissions plan
- **WHEN** the owner turns a model off in ⚙︎ Models or changes a thread setting
- **THEN** the main permissions are still plan

#### Scenario: Old values
- **GIVEN** a store with `thread_model` `opus` and `main_effort_claude` `high`
- **WHEN** the console starts
- **THEN** a new thread and a new session do not use them, and they are gone from the store after the next save

### Requirement: CON-143 The parent's task queue
Each task the main session hands (`[[console:thread]]` with `priority` and `after`) SHALL be kept in the sealed
store as a task of its thread with a priority (`high`, `normal`, `low`). A thread SHALL run one task at a time. The
console SHALL start eligible tasks in the order of CON-406 while fewer threads work than the places of CON-405 (one
waiting for the owner's answer, a usage limit or work outside (CON-479) holds no place), at every change, never only when a page is open.

#### Scenario: Urgent first, one place
- **GIVEN** `thread_max` is 1
- **WHEN** the main session hands `A` (normal) and then `C` (high) in one answer
- **THEN** `C` starts and `A` stays queued until `C` ends

#### Scenario: Two in parallel
- **GIVEN** `thread_max` is 2 and the accounts have room for two
- **WHEN** the main session hands `A` and `C`
- **THEN** both threads work at once

### Requirement: CON-144 A task waits for its prerequisites
A task with `after` SHALL stay blocked until the latest task of each named thread is done, whatever its priority
(CON-407). A failed, cancelled, stopped or unknown prerequisite SHALL keep it blocked. A hand that makes a cycle, or names
an unknown thread, SHALL be refused and the main session told why.

#### Scenario: B after A
- **GIVEN** `B` was handed with `after: ["A"]` and a high priority
- **WHEN** `A` still works
- **THEN** `B` is blocked, and it starts only after `A` is done

#### Scenario: A cycle
- **WHEN** a hand would make `A` wait for `B` and `B` wait for `A`
- **THEN** nothing new is queued and the main session gets a console message about the cycle

### Requirement: CON-145 The parent controls its threads
The main session SHALL control a thread with `[[console:control]] {"title", "action"}`: `stop` interrupts its task,
`continue` queues a stopped or failed task again on the same thread, `cancel` ends a task for good, `close` ends the
chat process but keeps the thread and its history (it takes no new task, CON-324), `priority` changes a waiting task's
priority. `POST /api/threads/control` (CSRF) SHALL do the same for the owner; each action is audited and its real result
told. There is no pause.

#### Scenario: Stop and continue
- **GIVEN** `A` works
- **WHEN** the main session writes `[[console:control]] {"title": "A", "action": "stop"}`
- **THEN** the turn is interrupted, `A` is stopped, and the main session is told
- **AND** after `continue` the same thread's session goes on and `A` works again

#### Scenario: Cancel and close
- **WHEN** the main session cancels `A`, then closes the thread `C`
- **THEN** `A` is cancelled and its history stays, `C`'s chat process ends, and a later task titled `C` goes to a new
  thread (CON-324)

#### Scenario: Priority does not preempt
- **WHEN** the owner raises a queued task's priority while another thread works and no place is free
- **THEN** the working thread goes on and the raised task is next

### Requirement: CON-146 The queue survives a restart
At start the console SHALL keep every task; a task that was running and has no live chat SHALL become stopped and
SHALL NOT run again by itself, but one that waits for work outside (CON-479) SHALL keep waiting; queued tasks SHALL be scheduled again. A task SHALL start only through one locked
change from queued to running, so a reconnect or a repeated marker never starts it twice.

#### Scenario: Restart while running
- **GIVEN** `A` works and `B` is queued
- **WHEN** the console restarts
- **THEN** `A` is stopped, not run again, and `B` starts when a place is free

### Requirement: CON-147 The parent sees its queue
Every console message to the main session about its threads SHALL end with its queue: the running tasks, the next
ones, and the blocked ones with their reason. `GET /api/threads` SHALL return each thread's tasks (id, task, priority,
after, state) and `thread_max`. The orchestrator's rule SHALL list the hand and control markers.

#### Scenario: A result with the queue
- **WHEN** `A` is done while `B` waits for it
- **THEN** the main session's message says `A` is done, then lists `B` as next

### Requirement: CON-148 A thread's reference under its message
In the main chat, each message that hands a task to a thread (CON-122) SHALL show right under it one reference card
per thread it named, and each console message with a thread's result (CON-123) one for that thread. A card SHALL be
one button (state icon, title in its own direction, state, chevron) that opens the thread. The kind (`delegation`,
`followup`, `result`) SHALL be read from the transcript, so the cards come back in place after a reload.

#### Scenario: A new thread and the same thread later
- **GIVEN** a main chat whose answer hands `Fix login` to a new thread
- **AND** two messages later another answer hands `Fix login` a new task
- **THEN** both answers have a card for `Fix login` under them, and both open the same thread
- **AND** after a reload the two cards are under the same two answers

#### Scenario: The approved arrow
- **WHEN** a card is drawn
- **THEN** a 64×40 curved arrow (the owner-approved paths) goes from the message to the card and stops before it,
  `brand` bowing down for a delegation or result, `muted` bowing up for a follow-up, mirrored when the message's text
  is left to right (a console report sits on the left, so its arrow starts there)
- **AND** no line crosses another message

#### Scenario: The result
- **WHEN** the thread ends its turn and the console tells the main session
- **THEN** that console message shows a card for the thread, with its real state

### Requirement: CON-149 A thread's header
Inside a thread the chat bar SHALL show a back button to the main session at the start, the thread's title and one
state badge (its icon and word, the same states as its card) and ⋯ on one centre line, with no project gear and no
line under the title (CON-217). The threads chip
(CON-124) SHALL NOT show inside a thread.

#### Scenario: Open a thread
- **WHEN** the owner taps a thread's card
- **THEN** the bar shows the back button, the thread's title and its state, and no threads chip

### Requirement: CON-150 The parent's threads grouped by state in the threads panel
The threads panel of a main session SHALL show a group per state (Running, Waiting on you, Queued, Blocked, Stopped,
Resolved, Cancelled) with its count and a fold, and one card per thread (state, title, model, done steps, time, meter)
with the controls of its current task (CON-145); a tap opens the thread. A step that cancels a task or closes a thread
SHALL first ask in the page's own box, and send nothing until confirmed.

#### Scenario: Controls
- **WHEN** the owner taps Stop on a running thread, or the priority step on a waiting one, or confirms its Cancel
- **THEN** the console gets that control for the thread (`POST /api/threads/control`) and the card moves to its new group

#### Scenario: What the box says
- **WHEN** a card's Cancel, Close all stopped, or End or Archive in a thread's own chat is tapped
- **THEN** the box names the thread (or the count), says that this is for good and that the chat history stays where
  there is one, and has a keep button (never labelled Cancel) and a red one with the step's own word
- **AND** it is never the browser's `confirm()`

#### Scenario: A Cancel by accident
- **WHEN** the owner taps Cancel on a thread, then Keep it, Esc or outside the box
- **THEN** no control is sent and the task stays as it was

#### Scenario: The task changed meanwhile
- **WHEN** the owner confirms, and the task is no longer the one asked about
- **THEN** it is not cancelled and the page says so

#### Scenario: Close all stopped asks once
- **WHEN** the owner taps Close all stopped and confirms the box with the count
- **THEN** those threads that are still stopped are closed

#### Scenario: End in a thread's chat
- **WHEN** the owner taps End or Archive in a thread's own chat
- **THEN** the chat ends only after the box is confirmed

#### Scenario: No question
- **WHEN** the owner uses the pane's Back, a sheet's Close or Stop, or finished threads are cleaned up by themselves
- **THEN** nothing is asked; `[[console:control]]` lines and the API are unchanged

#### Scenario: Groups
- **GIVEN** a main session with a done thread, a running thread, a queued one and one blocked by the running one
- **WHEN** the owner opens the threads panel
- **THEN** the groups are Running, Queued, Blocked, Resolved in that order, and the blocked card names its prerequisite

### Requirement: CON-151 The folded checklist above the message box
While a main session has threads at work, the chat SHALL show above its message box one folded line of the checklist
(the running task, and "N more") and an "N threads" chip; a tap on the line SHALL open its thread (CON-289), a tap on the
chip SHALL open the threads panel.

#### Scenario: Work in progress
- **GIVEN** a main session with two running tasks and one queued
- **THEN** above the message box the folded checklist and a "3 threads" chip show, and a tap on the chip opens the panel

### Requirement: CON-152 One main session per project
The console SHALL keep one main session per project. Only it SHALL hand tasks to threads. A project chat that the owner
opens new, or writes a message in, SHALL become the project's main session at once, with no question and no note; a
thread never does. A project with none takes its newest console session that has threads, else its newest one. The
home's first message in a project SHALL go to its main session. Older sessions SHALL stay; nothing is deleted.

#### Scenario: Two chats in one project
- **GIVEN** a project whose main session is A
- **WHEN** the owner opens a second chat B of the project
- **THEN** B shows no note and no button, and A is still the main session

#### Scenario: The owner picks another one
- **WHEN** the owner sends a message in B
- **THEN** B is the project's main session (its card shows the badge) and that answer already hands tasks to threads

### Requirement: CON-153 The thread beside its main session on a desktop
On a screen 1100px wide or more, opening a thread from its main session SHALL show the thread in a second pane beside
the main session, both live; Close SHALL leave the main session alone. A narrower screen SHALL keep one pane with Back.
Only the console's own page MAY frame the console.

#### Scenario: Desktop
- **GIVEN** a 1440px screen with a main session open
- **WHEN** the owner opens one of its threads
- **THEN** the thread shows beside the main session and both can be written to

#### Scenario: Narrow again
- **GIVEN** a thread open beside its main session
- **WHEN** the screen becomes narrower than 1100px
- **THEN** the pane closes and the thread opens in the one pane with Back

### Requirement: CON-154 Projects-first navigation with a back stack
The console's navigation SHALL be Projects, Chat, Tasks, Terminal and Settings: a bottom bar on a phone, a dock at the start side
on a computer. Projects SHALL list each project with its active threads and open its main session. Chat SHALL show the
chat list, or the open chat when the list shows. Back (the chat's Back, the browser's back or a swipe from the back edge)
SHALL go thread → main session → the list it was opened from, and settings page → settings list, never to the Terminal.

#### Scenario: Back from a thread
- **GIVEN** a thread opened from its project's main session on a phone
- **WHEN** the owner swipes from the back edge twice
- **THEN** the main session shows, then the projects, and the Terminal never opens

#### Scenario: Settings
- **WHEN** the owner opens a settings page from the Settings tab and swipes back
- **THEN** the settings list shows

#### Scenario: Five places
- **WHEN** the owner opens the console on a 320px phone
- **THEN** the five places are in one row with their names, and Tasks is in the middle

### Requirement: CON-155 Swipe a message to reply
Pulling a chat message sideways past a clear point (or a double click with a mouse) SHALL put a quote of it above the
message box, with its author and a way to remove it; the sent message SHALL start with the quote and its bubble SHALL show
it, also after a reload. A short pull SHALL return the message with no reply, and a pull that starts at the screen's back
edge SHALL stay Back (CON-154).

#### Scenario: Reply to an answer
- **WHEN** the owner pulls an AI message past the point and sends a message
- **THEN** the sent message starts with the answer's quote and its bubble shows the quote

#### Scenario: A short pull
- **WHEN** the owner lets go of a message before the point
- **THEN** it goes back and nothing waits above the box

### Requirement: CON-156 Chat cards with Pin and Archive, and the app filter by Search
Each card of the chat list SHALL hold its own Pin and Archive actions; pinned chats SHALL come first, kept by the console
for every device (`POST /api/sessions/pin`). The app filter SHALL sit beside the Search field and keep only the chats of
the picked app.

#### Scenario: Pin a chat
- **WHEN** the owner pins a chat from its card
- **THEN** it comes first in the list, also after a reload and on another device

#### Scenario: Filter by app
- **WHEN** the owner picks an app in the filter beside Search
- **THEN** only the chats that app made are listed, and the pick stays in this browser

### Requirement: CON-157 Usage as two concentric rings
The header's usage button SHALL show the 5-hour use as the outer ring and the weekly use as the inner ring, each with its
number in its own window's colour; its popover SHALL be a non-modal dialog that does not block the page.

#### Scenario: Two windows
- **GIVEN** an account at 30% of its 5 hours and 60% of its week
- **THEN** the outer ring is 30% full and the inner ring 60%

#### Scenario: A panel that does not block
- **WHEN** the owner opens the usage panel
- **THEN** it is a dialog with `aria-modal="false"`, the chosen account under its title, Close, and Token history
  and AI accounts at its foot
- **AND** a tab under it works at once and closes the panel

### Requirement: CON-158 Settings as in the approved design
Settings SHALL have one title, its menu SHALL start at General (then AI accounts, Models, Token history, Memory,
Plugins, Devices, Network, Appearance, Language, Console, Changes), Updates SHALL be inside Console, Devices SHALL show the real ways to add
one, and on a computer the menu and one page SHALL sit side by side. The Settings tab SHALL always open the app's
settings, never a project's; a project's own SHALL open from its gear in the Projects tab, and New project SHALL
open the form.

#### Scenario: One title
- **WHEN** the owner opens Settings
- **THEN** the page has one title and General is the first group

#### Scenario: Side by side on a computer
- **WHEN** the owner opens Settings on a computer from inside a project's chat
- **THEN** the menu and General sit side by side, General marked as open, no back button, and no project's settings

#### Scenario: A project's gear
- **WHEN** the owner presses a project's gear in the Projects tab
- **THEN** Projects opens at that project, its icon button focused

### Requirement: CON-159 Every approved size fits
Every console screen SHALL fit 320, 390, 768, 1024, 1440 and 1920 px wide and 740×360, in both languages and themes,
with no sideways scroll and no clipped title. A phone on its side (at most 30em high, at least 40em wide) SHALL use the
dock at the start side, so the chat keeps its height.

#### Scenario: A narrow phone
- **WHEN** the console opens at 320 px
- **THEN** no screen scrolls sideways

#### Scenario: A phone on its side
- **WHEN** the console opens at 740×360
- **THEN** the navigation is the dock at the start side and the chat's header, messages and box all show

### Requirement: CON-162 The desktop workspace
Over 900 px the console SHALL show the prototype's workspace: the list (Projects or Chat, picked by the dock) as a
column beside the conversation, and from 1100 px the main session's threads as a column at the end side. Each column
SHALL scroll on its own, hide and take a width at its inner edge; the browser keeps both. A narrower screen SHALL keep
one view at a time with Back.

#### Scenario: A project on a desktop
- **WHEN** the owner opens a project from the list on a 1440 px screen
- **THEN** its main session opens beside the list, the project is marked in the list, and its threads show at the end side

#### Scenario: Hide and resize
- **WHEN** the owner hides the threads column or drags the list's edge
- **THEN** the column hides (the threads chip above the message box shows it again, CON-216) or the list takes the new width, also after a reload

#### Scenario: A phone
- **WHEN** the console opens at 390 px
- **THEN** the list and the chat are separate views and the chat has Back to the list

### Requirement: CON-161 Each thread's own checklist
The console SHALL keep each thread's steps from its own to-do list (Claude's TodoWrite, Codex's todo_list), cleared
for a new task, and show them under its card and on top of its own chat with "N of M steps" and the percent: done
struck through, running turning, pending an empty circle (CON-287), then Show more. A turn that ends with open steps
SHALL NOT end the task: the thread is told to go on, at most twice per task, then it waits like a question.

#### Scenario: Waiting with open steps
- **WHEN** a thread waits for work outside (CON-479)
- **THEN** it keeps its open steps

#### Scenario: Live steps
- **GIVEN** a thread's chat with 1 of 3 steps done
- **WHEN** its Claude writes a new to-do list with 2 of 4 done
- **THEN** the card on top of the chat shows "2 of 4 steps · 50%" and the running step

#### Scenario: Not done while steps are open
- **GIVEN** a running thread whose checklist has 2 open steps
- **WHEN** its turn ends without a question
- **THEN** its task stays running and the thread is told to go on with the open steps

### Requirement: CON-163 The header and the message box as the approved prototype
Inside a chat the header SHALL be one row: the project's tile, the title and its grey line (none in a main chat, CON-254), the
project's gear and a ⋯ menu (none in a main session, CON-216). The message box SHALL be one
rounded box with the text on top and its tools, the context ring (real numbers only), the model and Send under it. A
message's code block SHALL have a head with its language and Copy. On a phone the threads SHALL be a page of their own. The
app header SHALL read left to right.

#### Scenario: A chat on a desktop
- **WHEN** the owner opens a project's main session on a 1440 px screen
- **THEN** the header shows the project's tile, the project's name with its state dot and the gear on one line
- **AND** the message box shows attach and dictation at the start, the context ring, the model and Send at the end

#### Scenario: A code block
- **WHEN** an answer holds a fenced `python` block
- **THEN** its head shows `python` and Copy, which copies only the code

#### Scenario: The context before the first answer
- **WHEN** the owner opens the context ring of a new chat
- **THEN** it says the numbers come after the first answer, and shows the percent once Claude sends them

#### Scenario: Threads on a phone
- **WHEN** the owner presses the threads chip on a 390 px screen
- **THEN** the threads fill the screen between the app header and the tabs, with their footer, and Back returns to the chat

### Requirement: CON-164 The memory page as the approved prototype
⚙︎ Settings → Memory SHALL show the saved rules count and Export all, "Waiting for your approval" with every rule an
open chat proposed (CON-34) and not yet answered (its project, who suggested it, Save for, Approve & save, Dismiss), the
folders (CON-105), the characters used as a bar, the New rule form that Edit fills, and the code index row. A page
answer SHALL act as the chat's card: only the owner saves, it is audited, the card closes. Remove SHALL ask inline.

#### Scenario: A proposal saved for another project
- **GIVEN** a chat of `work` whose Claude proposed "Keep the box two rows high"
- **WHEN** the owner picks `other` under Save for on ⚙︎ Memory and presses Approve & save
- **THEN** the memory has the rule for `other`, the proposal leaves the page, and the chat's card says it was saved

#### Scenario: Dismiss
- **WHEN** the owner presses Dismiss on a proposal
- **THEN** the memory is unchanged and the proposal leaves the page

#### Scenario: Remove asks first
- **WHEN** the owner presses Remove on a rule
- **THEN** "Remove this rule?" shows under it with Remove rule and Keep rule, and only Remove rule removes it

### Requirement: CON-165 List filters as the approved prototype
The chat list SHALL have the filters All (not archived), Active, Pinned and Archived as segments under Search; the
Projects list SHALL have All, Pinned and Archived with Pin in each row and Restore in an archived row; the threads
column and the phone's threads page SHALL have All, Active (with its count) and Waiting. A project's pin and archive
SHALL be kept by the console for every device; archive only hides it from the list. A list keeps its pick in this browser.

#### Scenario: Archived chats
- **GIVEN** an archived chat and two others
- **THEN** All lists the two others, and Archived lists only the archived chat, also after a reload

#### Scenario: Pin and archive a project
- **WHEN** the owner pins `ArcaneBot` from its row
- **THEN** it moves under Pinned, also on another device
- **WHEN** the owner archives `Old shop` on its card in ⚙︎ Settings → Projects
- **THEN** it shows only under Archived, with Restore, and its folders and chats stay

#### Scenario: Threads waiting on the owner
- **GIVEN** a working thread, a thread with a question and a done thread
- **THEN** Active says 2 and lists two, and Waiting lists only the thread with the question

### Requirement: CON-166 The language page as the approved prototype
⚙︎ Settings → Language SHALL show "Interface language" as two choices, English (left to right) and فارسی (right to
left), the picked one checked; "Dictation" with the recognition language picked apart from the page's (Follow interface
language, English US or UK, Persian, Arabic, German, French, Spanish), kept on this device; and a preview of a Persian
message with English code that stays left to right.

#### Scenario: The dictation language
- **GIVEN** the page in Persian
- **WHEN** the owner picks English (UK) as the recognition language
- **THEN** the microphone shows EN and dictates with `en-GB`, also after the page turns English and back

### Requirement: CON-167 Device flows inside the console
⚙︎ Settings → Devices SHALL ask the kind of the new device. A phone or tablet SHALL get the QR of Dalan's one-time link
(`POST /.dalan/passkey/device`) with the time left, Copy link, New code and Cancel; when the time is up the QR goes. A
computer SHALL get the setup command with Copy and a field for its six-digit code (`POST /.dalan/passkey/approve`). A
wrong or old code, too many tries, or a console not opened through Dalan SHALL each say so. No sample QR, code or device.

#### Scenario: A phone
- **WHEN** the owner picks Phone or tablet and Continue
- **THEN** the QR of a new one-time link shows with "Works for 5:00", Copy link copies that link, and New code makes another

#### Scenario: A computer
- **WHEN** the owner picks Computer, Continue, and types a code that Dalan does not know
- **THEN** the page says the code was not found or is too old, and the code stays to fix
- **WHEN** the owner types the right code
- **THEN** the page says the computer is approved

### Requirement: CON-168 A project's own settings as the approved prototype
A project's gear (its row in Projects and the chat header) SHALL open "Project settings": one dialog with the tabs
General, Memory, Folders, Plugins (CON-520) and Usage, and "Save changes" at the bottom, where every setting of the project lives. The
project's goal and instructions SHALL go to every session and thread of the project with its memory (CON-33).

#### Scenario: The tabs
- **WHEN** the owner opens a project's settings
- **THEN** General holds the name, icon and colour, the folders' count, the instructions (at most 16,000 characters),
  "Automatically resume work after usage limits reset" (on by default, CON-225), Archive or Restore, and Delete (asks
  first); there is no model of the project (CON-121)
- **AND** Memory holds the initial goal (at most 8,000 characters), the rules of this project and of all projects, and a
  field to add a rule; Folders lists the folders with Add and Remove; Usage shows the tokens of the project's sessions
  and threads in the last 90 days, read from their own transcripts, with no sample or price
- **AND** Plugins holds the project's plugins (CON-520, CON-521)
- **AND** on a phone the tabs are a row on top; on a computer they sit at the start side, the page beside them

#### Scenario: Settings page headings
- **WHEN** the owner opens any Settings page
- **THEN** it starts with the page's icon in a tile, its title and one line on what it holds, and on a computer the
  Settings menu is a sidebar beside the page

#### Scenario: Instructions reach every session
- **GIVEN** the project `shop` with the instructions "Write tests first." and the goal "Ship the shop"
- **WHEN** a new session or thread of `shop` starts, on any account or engine
- **THEN** it is told both, with the project's memory rules

#### Scenario: A new name
- **WHEN** the owner renames `work` to `shop` in its settings and saves
- **THEN** the project, its rules, its sessions and its main session are under `shop`, and a taken name is refused

#### Scenario: A limit resets
- **GIVEN** a thread of a project with "Automatically resume work after usage limits reset" on, stopped by its account's usage limit
- **WHEN** the limit's reset time has passed and the account's usage has room (CON-226)
- **THEN** the thread's task is queued again and goes on where it stopped; with the switch off it waits for the owner

#### Scenario: Unsaved changes
- **WHEN** the owner changes the instructions and presses Close
- **THEN** the dialog asks to keep editing, discard or save and close, and closes only after the answer

### Requirement: CON-169 The terminal page as the approved prototype
The Terminal tab SHALL be one card: the shell tabs (CON-71), a tool row (CON-234) with the buttons Rename,
Search, Copy and Clear, the real shell screen, the phone key bar, and a status line with the connection and
"Ready · N shells". There SHALL be no command box: the owner types in the screen itself (CON-172). There SHALL be no
command history and no quick command chips. The screen SHALL be light in the light theme and dark in the dark theme.
The shell stays the real one.

#### Scenario: A command from the box
- **WHEN** the owner opens the Terminal tab, types `ls` in the screen and presses Enter
- **THEN** there is no command box or Run button under the screen, and `ls` and Enter go to the shown shell
- **AND** `ls` is not kept or shown anywhere else

#### Scenario: A chip
- **WHEN** the owner opens the Terminal tab
- **THEN** there is no row of command chips and no Command history button (CON-172)

#### Scenario: Rename, search, copy, clear
- **WHEN** the owner renames a shell
- **THEN** its tab shows the new name, kept in this browser
- **AND** Search finds lines of the screen and its history and scrolls to them; Copy puts the selection (or all lines) on the clipboard; Clear empties the screen

#### Scenario: Both languages
- **WHEN** the page is Persian
- **THEN** the card mirrors, and the screen stays left to right

### Requirement: CON-170 Token history inside Settings as the approved prototype
Token history SHALL be the Settings page `#settings/tokens`, with the Settings menu and the page heading, and Back to the Settings list on a phone. Its parts SHALL be Settings sections (a title over one bordered box): the filter chips, three stat cards, "Tokens per day" with each engine's total, By app, Tokens by type, Breakdown and Totals. The old address `#tokens` SHALL open the page.

#### Scenario: Parts in order
- **WHEN** the page shows data
- **THEN** the filters come first, then the stat cards (tokens processed, output tokens, sessions), the chart section, By app, Tokens by type, Breakdown and Totals

#### Scenario: Opened from Settings
- **WHEN** the owner presses the Token history row in Settings
- **THEN** the address is `#settings/tokens`, the Settings menu stays and the stat cards, chart and tables show

#### Scenario: Old address
- **WHEN** the console is opened at `#tokens`
- **THEN** it shows the Token history page of Settings

#### Scenario: Both languages
- **WHEN** the page is Persian
- **THEN** the sections mirror, and numbers are in page digits, left to right inside

### Requirement: CON-171 AI accounts as cards like the approved prototype
The Settings page `#settings/accounts` SHALL show each AI account as a card in a grid of two columns (one on a phone), with no card around the page. A card SHALL have the account's icon, name and detail, the radio that makes it the default of new sessions, both limit bars with their reset times, and a footer with a Default badge, Edit and Remove. The toolbar above the grid SHALL have the "Defaults for new conversations" tag, Refresh and Add account.

#### Scenario: One card per account
- **WHEN** the console has the PC account and two more
- **THEN** the grid shows three cards, the default one marked and filled, and each card shows its 5-hour and weekly bars

#### Scenario: Limit reached
- **WHEN** an account's 5-hour or weekly use is 100%
- **THEN** its card shows a red line saying the limit is reached

#### Scenario: The PC account
- **WHEN** the card is the PC account
- **THEN** it has no Edit or Remove and its footer says System account

#### Scenario: Both languages
- **WHEN** the page is Persian
- **THEN** the cards mirror and the numbers are in page digits

### Requirement: CON-173 Models list like the approved prototype
The Settings page `#settings/models` SHALL list the available engines and models as a card per engine with switches.
It SHALL have no default model list (CON-121).

#### Scenario: Pick the default model
- **WHEN** the owner wants another model for a session
- **THEN** they pick it in that chat's bar; this page has no default model list and saves no default model

#### Scenario: Engines and models
- **WHEN** the page shows the available models
- **THEN** each engine is a card with its count, Turn all on or off, a switch for the engine and one switch per model

#### Scenario: Both languages
- **WHEN** the page is Persian
- **THEN** the lists mirror and the numbers are in page digits

### Requirement: CON-172 Typed input is never shown or kept
The owner SHALL type straight into the shell screen: every key SHALL go to the shown shell as it is pressed, so the
shell's own keys work. On a touch screen a tap on the screen SHALL open the phone keyboard, and the key bar's Shift and
Ctrl SHALL change the next key. The screen's hidden field SHALL use text of at least 16 px. Nothing typed SHALL be kept
(browser storage, the console, logs) or shown outside the shell's own screen.

#### Scenario: A sudo password
- **WHEN** a shell runs `sudo` and asks for the password, and the owner types it in the screen and presses Enter
- **THEN** the shell's own echo keeps it off the screen, it goes to the shell once, and it is in no storage, page text or log

#### Scenario: Exactly as typed
- **WHEN** the owner types `echo  a ` in the screen and presses Enter
- **THEN** the shell gets each key as pressed, spaces too, then Enter

#### Scenario: The shell's own prompt
- **WHEN** the shell waits at its prompt and the owner presses ↑ (keyboard or key bar) or Tab
- **THEN** the key goes to the shell, so its own history and completion work

#### Scenario: Typing on a phone
- **WHEN** the owner taps the screen on a phone and types `ls`, Backspace, `s` and Enter
- **THEN** the keyboard opens, and the shell gets `l`, `s`, Backspace, `s` and Enter, each as it is pressed

#### Scenario: Ctrl and Shift from the key bar
- **WHEN** the owner presses Ctrl on the key bar, then `c` on the phone keyboard; then Shift, then `a`
- **THEN** the shell gets Ctrl+C, then `A`

#### Scenario: The cursor above the keyboard
- **GIVEN** a screen full of lines
- **WHEN** the phone keyboard opens and covers the lower half of the screen
- **THEN** the screen and the key bar are above the keyboard and the cursor's line is shown

#### Scenario: The old history
- **WHEN** the page loads in a browser that kept `ac.term.hist` (m215)
- **THEN** it is removed

### Requirement: CON-174 Plugins as cards like the approved prototype
The Settings page `#settings/plugins` SHALL show each plugin as a card in a grid of two columns (one on a phone). A card SHALL have the plugin's icon, its name with its kind, a pill that says Installed or Not installed, one line about what it does, and a footer with a GitHub button and, while it is not installed, an Install button (or a note that it is for Linux and macOS only). Installing SHALL still need a tap.

#### Scenario: One card per plugin
- **WHEN** the console lists three plugins and one is not installed
- **THEN** the grid shows three cards and only the missing one has Install

#### Scenario: Both languages
- **WHEN** the page is Persian
- **THEN** the cards mirror and the page does not scroll sideways on a phone

### Requirement: CON-175 Chat list cards like the approved prototype
A chat card SHALL show the chat icon (a monitor for a local model), the title, one line of its last prompt (if known),
a coloured state word (Ready, Working, Waiting on you, the usage limit…) with chips for its model, its app and its
project, then its own account and the time of its last use. Pin, Threads and Archive (or Delete) SHALL be small quiet
icon buttons at the bottom end of the card, 36 px on a phone, never covering the last line; what they do SHALL not change.

#### Scenario: A card with a last prompt
- **WHEN** a chat has a last prompt, the account "work" and a project
- **THEN** the card shows its title, the prompt on one line, the state, the model, app and project chips, and "work · time" last

#### Scenario: Both languages
- **WHEN** the page is Persian
- **THEN** the card mirrors, the project icon comes before its name, and the page does not scroll sideways on a phone

### Requirement: CON-176 Project groups like the approved prototype
The Projects list SHALL show a Pinned group over an All projects group when a project is pinned. A project row SHALL show its icon, its name and, under it on one line, its active threads. The row's gear (the project's settings) SHALL take no room and appear on hover or keyboard focus where there is a mouse, and SHALL always show on a touch screen. What Pin, the gear and a tap on a row do SHALL not change.

#### Scenario: Groups and room
- **WHEN** one project is pinned
- **THEN** the list shows Pinned over All projects, and a row's threads line is not cut

#### Scenario: The gear on a mouse screen
- **WHEN** the mouse is over a row
- **THEN** its gear shows and opens that project's settings

### Requirement: CON-178 General as rows like the approved prototype
Settings → General SHALL be three titled boxes of tall rows (Workspace, Navigation & history, Context & continuity), each
row with its icon, its name, one grey line and its control at the end. The automatic compact, the compact before an account
switch, the smallest context (tokens), the idle time (minutes) and the account-switch carry SHALL be rows of Context &
continuity, saved as before.

#### Scenario: Context settings in General
- **WHEN** the owner changes the idle time in General
- **THEN** the console saves it in seconds and shows the new value, with no other page opened

### Requirement: CON-177 The Console page like the approved prototype
The Console page in Settings SHALL show a hero card (the Console name, its tagline and a Ready state), then an Installation box with the version and the data folder, then a Maintenance box with one row each for Restart, Hard refresh, Check for update (only when the console can update), Automatic update (same condition) and the Log. Each row SHALL show its name, one grey note and its button or switch at the end. What each button does SHALL not change.

#### Scenario: The page rows
- **WHEN** the Console page is open
- **THEN** the hero card, the Installation box and the Maintenance box show, and Hard refresh is a button at the end of its row

### Requirement: CON-179 Connected devices in Settings → Devices
Settings → Devices SHALL start with "Connected devices": one row per passkey of the owner from `GET
/.dalan/passkey/devices` (SITE-63), with its name and when it was added and last used; this browser's row SHALL have a
"This device" badge, every other row a small Revoke that asks first and then posts `/.dalan/passkey/revoke`. A console not
opened through Dalan SHALL say so in the box. No sample device.

#### Scenario: Revoke the old laptop
- **GIVEN** the owner's passkeys "iPhone" (this device) and "Old laptop"
- **WHEN** the owner presses Revoke on "Old laptop" and confirms
- **THEN** the row goes, a toast says it was revoked, and "iPhone" stays with "This device"

### Requirement: CON-180 Projects tab icon like the approved prototype
The Projects tab of the console SHALL show one plain folder icon, as in the approved prototype, with no extra stacked shape.

#### Scenario: One folder
- **WHEN** the console shows its tab bar
- **THEN** the Projects tab icon is a single folder shape

### Requirement: CON-181 The Chat tab holds general chats
As in the approved design, the Chat tab SHALL list general chats, never a project's main session or a thread. New chat
SHALL sit at the bottom of the column and start a chat of no project in the console's own chats folder (only this user,
outside the console folder), with no project to pick, "General chat" under its title, no project gear and "Ask Console
anything…" in its box. In Persian the tab is «گفت‌وگو».

#### Scenario: New chat
- **WHEN** the owner presses New chat at the bottom of the Chat tab's column
- **THEN** a chat opens in the chats folder with no project, "General chat" under its title and no project gear
- **AND** a project's main chat's box says "Message to ArcaneBot project…" (CON-220), a thread's "Message this thread…"

#### Scenario: The main session is not in the Chat tab
- **GIVEN** a project whose main session is A
- **WHEN** the Chat tab lists the chats
- **THEN** A is not listed, and opening the project in the Projects tab opens A

### Requirement: CON-182 The usage panel of the approved design
Outside a chat (CON-119) the header rings' panel SHALL show, as the approved design, "Account usage" with the account and its engine under it,
the account's 5-hour and 7-day windows, each with its "% used", a bar and its reset, then Token history and AI accounts.
It SHALL list no other account; a local model SHALL show its name and no invented limits.

#### Scenario: One account's windows
- **GIVEN** the default account Work at 30% of its 5 hours and 90% of its week
- **WHEN** the owner opens the header's panel
- **THEN** it shows "Work · Claude", "5-hour window 30% used" and "7-day window 90% used" in red, and no account list

### Requirement: CON-183 General and Models as the approved design
Settings → General's Workspace SHALL hold "Project details" with a small Manage project button, which opens that project
in Projects (the new project form when there is none), then "Terminal access". There SHALL be no Chat page: its parts
SHALL be in Models as "Main chat defaults" (permissions) and "Child threads", and `#settings/chat` SHALL open Models. The
menu SHALL use the design's icons.

#### Scenario: Manage project
- **WHEN** the owner presses Manage project in General
- **THEN** Settings → Projects opens at the selected project

### Requirement: CON-184 Plugins page as the approved catalog
Settings › Plugins SHALL show one project (a picker when there are several) with the number of its enabled plugins, then
"Built-in plugins": a card per project tool in the design's order, each with its icon, name, tag, one line, the project's
switch (the CON-103 toggle), "Enabled for this project" or not, GitHub, and Install when the tool installs on this PC
(CON-102). Caveman SHALL be a project tool too.

#### Scenario: Turn a plugin on for a project
- **WHEN** the owner turns Playwright on in Settings › Plugins with ArcaneBot picked
- **THEN** the console turns Playwright on in ArcaneBot's first folder, as the project's own row does

### Requirement: CON-185 Custom plugins
Settings › Plugins SHALL let the owner add, edit and remove their own plugins: a remote MCP server (HTTPS, or HTTP on this
computer; no sign-in, OAuth, or a token from a named variable), a local MCP server (a program and its arguments as words,
never a shell; names of variables only), or a Claude Code plugin from a marketplace. Each SHALL turn on per project in its
first folder with Claude's CLI at local scope and count as on only after its job ends well. Remove SHALL ask first.

#### Scenario: A remote MCP server for one project
- **WHEN** the owner adds "Docs Server" at `https://mcp.example.com/mcp` with token variable `DOCS_TOKEN` and Enable for this project
- **THEN** the console runs `claude mcp add --scope local --transport http --header "Authorization: Bearer ${DOCS_TOKEN}" docs-server https://mcp.example.com/mcp` in that project's folder
- **AND** its card shows the switch on

#### Scenario: A bad address
- **WHEN** the owner gives `http://mcp.example.com/mcp` or an address with a password
- **THEN** nothing is saved and the form says why

### Requirement: CON-186 Chat messages as the approved design
The first message of each turn SHALL have a heading: a round user mark or a "C" tile, "You" or "Console" (in Persian «کنسول», the same "C" tile), and its hour. The
user's words SHALL sit in a framed box and answers SHALL be indented under the heading (not on a phone), in one centred
column. Copy SHALL be only on code blocks (CON-221), never under an answer.

#### Scenario: A turn
- **WHEN** the owner sends a message and the answer comes
- **THEN** "You" with the hour heads the framed message, "Console" with the hour heads the answer, and no Copy sits under it

### Requirement: CON-187 Appearance and Console page as the approved design
Appearance SHALL show the theme as three cards with a small picture, an accent grid with Custom, a Custom color box with a
picker and a hex field, and a Reduce motion switch kept on this device that stops transitions and moving progress. The
Console page SHALL show the Activity log navigation row and a Source row with the build's revision and View source.

#### Scenario: Reduce motion
- **WHEN** the owner turns Reduce motion on
- **THEN** the page stops its transitions and animations on this device, also after a reload

#### Scenario: A hex color
- **WHEN** the owner types `#C0392B` in Hex color
- **THEN** the accent becomes that color and Custom is picked

### Requirement: CON-188 Floating bottom navigation on a phone
On a phone the bottom navigation SHALL be a bar docked to the bottom edge of the screen, edge to edge, with a soft line
on top, a see-through background with a blur, no rounded corners and no gap under it, in Safari and in the iPhone
home-screen app. Its buttons SHALL sit in a centred row at most 380px wide, and the picked tab SHALL be on
`--brand-soft`. It SHALL stay in the page flow so it never covers the message box. On a computer the dock SHALL stay as
it is.

#### Scenario: A phone
- **WHEN** the console opens at 390 by 844
- **THEN** the navigation is a bar on the bottom edge, as wide as the screen, and the picked tab has a tinted background

#### Scenario: A computer
- **WHEN** the console opens at 1280 by 800
- **THEN** the navigation is the square dock at the start side

### Requirement: CON-189 Buttons, fields and the desktop menu as the approved design
Console buttons SHALL be filled `--surface-2` with a soft line, 38px high, 14px words of weight 550 in the middle top
to bottom; small buttons 32px. Base text SHALL be 16px. On a computer the menu SHALL show each item's icon and words,
and mark the open section with a 3px brand bar on the wall side. The brand mark SHALL turn over to Dalan's gate on hover
or focus. A project's main session and its threads SHALL light Projects.

#### Scenario: Words in the middle
- **WHEN** any page of the console is open, in English or Persian, on a phone or a computer
- **THEN** the words of every one-line button sit within 1.5px of its middle, top to bottom

#### Scenario: The desktop menu
- **WHEN** the console opens at 1280 by 800 with icons-only tabs set for the phone
- **THEN** the menu shows the words of each item and the open one has a 3px bar on the wall side

### Requirement: CON-190 Projects page and New project as the approved design
On a computer the Projects tab SHALL open the picked project's main session beside the list. New project SHALL open a
dialog with the name, an optional goal, the icon and colour folded, and the folders, then Cancel and Create project;
Create SHALL save the project and open its main session. Add local folder SHALL open the folder picker (CON-489). Manage
project SHALL open its settings dialog. A project row SHALL show its active threads, else its goal. New project SHALL
end the column.

#### Scenario: A new project
- **WHEN** the owner fills the name and a folder in New project and presses Create project
- **THEN** the project is saved with its folders, icon, colour and goal, and its main session opens

#### Scenario: No folder
- **WHEN** the owner presses Create project with no folder
- **THEN** the dialog says to add at least one folder and nothing is saved

### Requirement: CON-191 The Chat tab as the approved design
The Chat tab SHALL show Select on its title row, the app filter beside Search, one label "General conversations" over
the cards (pinned, waiting, live, then the rest) and New chat at the bottom of the column. A new general chat SHALL show
the day, the chat icon and "A little room to think" until its first message; its header SHALL have Archive. On a
computer the Chat tab SHALL open a general chat, never a project's.

#### Scenario: One label
- **GIVEN** chats made by the console and by ArcaneBot, and one outside the allowed folders
- **WHEN** the owner opens the Chat tab
- **THEN** one label "General conversations" is over the cards, "Out of access" is last, and no section folds
- **AND** picking ArcaneBot in the filter beside Search lists only ArcaneBot's chats

#### Scenario: A new chat
- **WHEN** the owner presses New chat at the bottom of the column
- **THEN** the chat shows Today, the chat icon and "A little room to think" until the first message

#### Scenario: Back to the Chat tab
- **GIVEN** a computer showing a project's main session
- **WHEN** the owner presses the Chat tab
- **THEN** the general chat last opened opens beside the chat list

### Requirement: CON-198 Claude is found outside the service's PATH, and a start error names what is missing
When the `claude` setting and PATH have no Claude, the console SHALL look in `~/.local/bin`, `~/.claude/local` and the
install folders of CON-81, and SHALL put the found file's folder first on that Claude's PATH. A chat that cannot start
SHALL say which part is missing: "the claude program was not found" or "the folder … does not exist", never the
system's bare error. A general chat (CON-181) SHALL need no folder of the owner's: its own folder is made again when
it is gone.

#### Scenario: Claude installed by the native installer, console started by systemd
- **GIVEN** `claude` is only in `~/.local/bin`, not on the console's PATH
- **WHEN** the owner sends a message
- **THEN** Claude runs, with `~/.local/bin` first on its PATH

#### Scenario: No Claude anywhere
- **WHEN** the owner opens a chat and no Claude can be found
- **THEN** the error says the claude program was not found, and how to install it

### Requirement: CON-204 A thread always runs on the thread permissions
A thread's session SHALL run with the thread permissions (`thread_mode`, Settings › Chat › Threads) each time it starts:
when it is made, and each time it opens again (a new task, a continue, after a usage limit or a restart, or from the
page). The page's or the main session's permissions SHALL NOT apply to a thread.

#### Scenario: Reopened by a new task
- **GIVEN** thread permissions are Full access and a thread whose chat was closed mid-task, so its task stopped
- **WHEN** the main session continues it (or a task already queued on it starts)
- **THEN** its session resumes with `--permission-mode bypassPermissions`

### Requirement: CON-201 The phone's bottom bar sits close to the bottom edge
On a phone the bottom bar's background SHALL reach the bottom edge of the viewport, never past it, in Safari and in
the iPhone home-screen app. An installed app's root SHALL be 100vh high, so iOS grows a short viewport to the screen,
and SHALL take the bar's colour. The home-bar inset SHALL be padding inside the bar, never a margin under it. With no
home bar the buttons SHALL sit in the bar's middle, with no margin around it. Toasts SHALL stay above the bar.

#### Scenario: An iPhone home bar
- **WHEN** the console opens on an iPhone 15 (393 by 852) with a 34px home-bar inset, in English or Persian
- **THEN** the bar's bottom is the screen's bottom, and its buttons end at least 34px above it

#### Scenario: The iPhone home-screen app
- **GIVEN** the console as an iPhone home-screen app on a 393 by 852 screen, whose viewport is 393 by 793 (WebKit's
  short viewport) or 393 by 852
- **WHEN** it opens, in English or Persian
- **THEN** the console and the bar end at the viewport's bottom, never past it, the bar's buttons end at least 34px
  above it, and the root is 100vh high

#### Scenario: No home bar
- **WHEN** the console opens at 390 by 844 on a screen with no home-bar inset
- **THEN** the bar's bottom is the screen's bottom

#### Scenario: Android
- **WHEN** the console opens at 412 by 915 on Android, in English or Persian
- **THEN** the bar's bottom is the screen's bottom, it has no margin, and each button's middle is the bar's middle

#### Scenario: A phone turned sideways
- **WHEN** the console opens on an iPhone 15 turned sideways (852 by 393)
- **THEN** the navigation is the dock at the start side (CON-154), the full height, with no gap under it

### Requirement: CON-205 A thread's card opens its thread and the list comes back beside it
A thread's card under a message SHALL open the thread it shows, found by its id (by its title only while it has no id).
When a thread opens beside its main session (CON-153), the list column MAY fold to make room, but its "Show the list"
button SHALL show and SHALL bring the list back beside both chats; closing the thread SHALL leave the list as the owner
last set it.

#### Scenario: The list comes back
- **GIVEN** a 1440px screen with a main session and its sessions list open
- **WHEN** the owner opens a thread from its card or from the threads column
- **THEN** the thread shows beside the main session, the list folds, and "Show the list" shows it again

#### Scenario: A renamed thread
- **GIVEN** a card whose thread's title changed since
- **WHEN** the owner presses the card
- **THEN** that thread opens

### Requirement: CON-215 The parent chat as the approved prototype
A project's main session SHALL be titled by its project, with its state dot after the name (CON-254). The model menu
SHALL group the models by engine with readable names and a check. A thread's result SHALL show only as its card. Under an
answer only CON-221 applies (no buttons). The context panel SHALL add the chat's cumulative tokens (and cost when known). The
microphone SHALL have no language badge.

#### Scenario: A parent session
- **WHEN** the owner opens a project's main session
- **THEN** the header shows the project's name and its state dot, with no line under it

#### Scenario: A thread's result
- **WHEN** the console reports that a thread is done and the thread is known
- **THEN** only the thread's card shows under the arrow, not the report's text

#### Scenario: Cumulative tokens
- **WHEN** a turn ends with 12k tokens and the owner opens the context ring
- **THEN** the panel shows "Cumulative tokens 12k" under the context numbers

### Requirement: CON-216 A project's main session is always there
A project's main session SHALL NOT be ended, closed or archived from its header: its header SHALL show no ⋯ menu and
no threads button, only the project's gear. The chip above the message box SHALL be the one way to its threads and
SHALL show while the parent has any thread, with the number of its threads at work (CON-247); it opens the threads
panel, or on a wide screen shows the threads column again. Other chats keep their ⋯ menu.

#### Scenario: The main session's header
- **GIVEN** a project's main session with four threads: one working, one queued and two done
- **WHEN** the owner opens it
- **THEN** the header has the gear and no ⋯ or threads button, and the chip shows "2 active threads"

#### Scenario: Every thread done
- **WHEN** all its threads are done
- **THEN** the chip still shows, says "Threads" with no number, and opens them

#### Scenario: Another chat
- **WHEN** the owner opens a chat that is not a project's main session
- **THEN** its header keeps the ⋯ menu

### Requirement: CON-217 An empty thread and a new main chat
A thread with no message yet SHALL show the day line, the chat icon, its title and one line saying its work and result
return to the main chat. A project's new main chat with no message yet SHALL show the day line, the chat
icon, "A persistent home for <project>" and one line. The first message SHALL take the empty state's place. No empty
state SHALL show while the history loads.

#### Scenario: An empty thread
- **WHEN** the owner opens a thread that has no message yet
- **THEN** its title and the line about the main chat show under "Today"

#### Scenario: A new main chat
- **WHEN** the owner opens a project with no main session yet
- **THEN** "A persistent home for ArcaneBot" shows until the first message

### Requirement: CON-206 Swipe right on an empty place to go back on a phone
On a phone, a quick, mostly sideways swipe to the right on an empty place SHALL do what Back does (CON-154), in both
languages. It SHALL NOT start on a message, the message box, a control, a part that scrolls sideways or selected text.

#### Scenario: From a thread to the projects
- **GIVEN** a thread opened from its project's main session on a phone
- **WHEN** the owner swipes right twice on an empty place of the chat
- **THEN** the main session shows, then the projects

#### Scenario: Not on a message
- **WHEN** the owner swipes right on a message, the message box or a code block, or with text selected
- **THEN** the chat stays

#### Scenario: The left edge
- **WHEN** a swipe starts in the screen's left 24px (the browser's own back)
- **THEN** this swipe does nothing

#### Scenario: A computer
- **WHEN** the screen is a desktop workspace
- **THEN** a right swipe changes nothing

### Requirement: CON-199 Open pages keep their csrf token, and a refused upload still gets its answer
A page load by a user who already has a good console cookie SHALL keep that cookie's nonce, so the csrf token of
every open page (another tab, the thread pane's frame) stays good. A request refused for its csrf token SHALL have its
body read first (up to the upload limit), so the answer reaches the page and the relay never turns it into HTTP 502.

#### Scenario: Two photos while the thread pane is open
- **GIVEN** the page is open and the thread pane loads the page again in its frame
- **WHEN** the owner sends two photos at once
- **THEN** both go up, with no "bad csrf token" and no "HTTP 502"

#### Scenario: A refused upload
- **WHEN** an upload with a bad csrf token is sent
- **THEN** its answer is 403 "bad csrf token", never a reset line

### Requirement: CON-222 A pull request belongs to the thread that made it
A pull request link SHALL be recorded on the session whose AI text or tool result showed it. A project's main chat that
has any thread SHALL NOT record one (it only mentions or merges them), and pull requests it already holds SHALL be
dropped and not shown. A thread's pull requests SHALL show on its thread card, its row in the threads sheet and the line
above its own message box (CON-258). A chat with no threads SHALL keep its own pull requests as in CON-93.

#### Scenario: The main chat merges a thread's pull request
- **GIVEN** a main chat with threads, and a thread that made pull request 7
- **WHEN** the main chat prints the link of pull request 7
- **THEN** the main chat has no badge, and the thread card shows `PR7`

#### Scenario: A chat with no thread
- **WHEN** a chat with no threads prints a pull request link
- **THEN** its header and its session card show the badge

### Requirement: CON-223 The header badges never overlap
The badges of a chat header (CON-93) SHALL sit in their own row inside the title area and wrap, never under the buttons
at the end, never off the screen, at 320 px, 390 px and on a desktop, left to right and right to left.

#### Scenario: Many badges on a phone
- **GIVEN** a chat with five pull requests
- **WHEN** it opens at 320 px
- **THEN** no badge meets the title, the state dot or a button, and none leaves the screen

### Requirement: CON-224 A thread takes its main chat's account when it starts
A switch of a main chat's account SHALL change no thread at once, wake or send nothing to a finished, cancelled, closed
or stopped thread, and show no toast for a thread; CON-326 is the one exception. Just before a thread starts or goes on, it
SHALL prefer its main chat's eligible account of the same engine (CON-325), with no compact or carried text. A thread picked
by hand SHALL keep its account. Each move SHALL write one audit event.
#### Scenario: Idle and working threads
- **GIVEN** a main chat on `pc` with a finished thread and a working thread
- **WHEN** the owner switches the main chat to `tok`
- **THEN** no thread is restarted or sent anything, the working thread ends its turn on `pc`, and no thread toast shows

#### Scenario: The next task
- **GIVEN** that switch
- **WHEN** the main session gives the finished thread a new task
- **THEN** the thread goes on on `tok`

#### Scenario: A thread picked by hand
- **GIVEN** a thread the owner switched to `tok2` by hand
- **WHEN** the main chat is switched to `tok` and the thread gets a new task
- **THEN** the thread stays on `tok2`

#### Scenario: A thread paused by the limit
- **GIVEN** a thread paused because `rs1` is full
- **WHEN** the main chat is switched to `rs2`, which has room
- **THEN** the thread goes on once, on `rs2`

#### Scenario: The new account is full
- **GIVEN** a thread paused because `rs1` is full
- **WHEN** the main chat is switched to `rs3`, which is full too
- **THEN** the thread stays paused and nothing is sent to it

### Requirement: CON-225 The setting for automatic resume
Project settings, General, SHALL have one switch per project, "Automatically resume work after usage limits reset", kept in the
project's `auto_resume`, on by default. There SHALL be no second switch in the global Settings, and a saved `auto_resume` is kept.

#### Scenario: The words
- **WHEN** the owner reads the switch
- **THEN** its description says: "When enabled, the project's Parent Session automatically resumes interrupted work after AI account
  usage limits reset. It checks available usage capacity, including short-term and weekly limits, then coordinates the continuation
  of paused Threads according to their priorities and dependencies. Work remains paused when usage is unavailable or manual
  intervention is required." (also in Persian)

#### Scenario: Default and saved choice
- **WHEN** a project is created, or an older project has no `auto_resume`
- **THEN** its switch is on
- **WHEN** a project saved `auto_resume: false`
- **THEN** it stays off after a restart and nothing of it resumes by itself

### Requirement: CON-226 Usage capacity before a restart
The console SHALL resume interrupted work only when the account's usage is confirmed available. It SHALL read the account's
windows and treat a window with 100 percent used and a reset time in the future
as exhausted until that time. Work is eligible `resume_delay` seconds (60) after the last exhausted window resets. A read that
fails, has no window or shows 100 percent with a passed reset is unknown, never available.

#### Scenario: The 5-hour window resets, the weekly one has room
- **GIVEN** an interrupted thread whose account has its 5-hour window full until 12:00 and the weekly window at 10 percent
- **WHEN** 12:00 and the safety delay have passed and the usage shows room
- **THEN** the thread goes on

#### Scenario: The weekly window is still full
- **GIVEN** the same thread with the weekly window full until a later time
- **WHEN** the 5-hour window has reset
- **THEN** the thread stays paused, with the weekly reset as the time it waits for
- **WHEN** the weekly window has reset and its delay has passed
- **THEN** the thread goes on

#### Scenario: Unknown capacity
- **WHEN** the usage cannot be read or shows no window
- **THEN** the console asks again after a backoff (`resume_backoff` 60 s, doubled, at most 15 minutes), at most `resume_tries` times (5), and then leaves the work paused with the reason in the audit log

### Requirement: CON-227 The main session resumes its own work and its threads
When a usage limit stops the main session of a project in a turn, the console SHALL keep a record of it (session, project,
account, window, reset time). When the account has room, it SHALL tell the main session to go on, with the queue, and put the
limited threads back in the queue with task, session and messages kept; priorities, prerequisites and `thread_max` rule which
starts. Work on a still limited account waits for its own account.

#### Scenario: The main session goes on
- **GIVEN** a main session stopped by its account's limit
- **WHEN** the limit has reset and the usage has room
- **THEN** it is told once to go on, with the queue
- **AND** the scheduler does this itself: no model decides, and the audit log says `scheduler`

#### Scenario: Many threads
- **GIVEN** threads of one project stopped by a limit, with priorities, and `thread_max` 1
- **WHEN** the account has room
- **THEN** they restart one at a time by priority, none twice

### Requirement: CON-228 A pending resume is kept and never doubled
A pending resume SHALL live in the store, so a restart keeps it, and SHALL run once. Work the owner stopped, cancelled or closed,
a question or permission waiting for the owner, and an ended session SHALL NOT be resumed. A turn that hits the limit again counts
one try, a finished turn clears the tries. With the project's switch off nothing resumes and the pause stays.

#### Scenario: A restart while a resume is pending
- **GIVEN** a limited thread
- **WHEN** the console restarts before the reset
- **THEN** its task is still kept and it goes on after the reset

#### Scenario: Not resumed
- **WHEN** the owner (or the main session) cancels a limited thread's task, or the switch is off
- **THEN** it is not resumed

#### Scenario: The limit comes back
- **WHEN** a resumed turn hits the limit again and again
- **THEN** each try waits longer, and after `resume_tries` tries the work stays paused

### Requirement: CON-236 The settings menu folds away on a computer
On a computer (50em and wider) the Settings menu's head SHALL hold its title and a fold button at the end. Folded, the menu
SHALL be hidden, the page SHALL use the whole width and a button at the start of the page SHALL show the menu again. The state
SHALL be kept in this browser. Sign out SHALL stay in the menu.

#### Scenario: Fold and show
- **WHEN** the owner presses the fold button and reloads the page
- **THEN** the menu is still folded, and the button at the page's start brings it back

### Requirement: CON-237 The phone settings list is flat rows
Under 50em the Settings list SHALL be rows of at least 58 px, each over a 1 px line, with no box around the list and no value at
the end of a row (the › stays). A page's back row (‹ and the title) SHALL span the full screen width with its line.

#### Scenario: A phone
- **WHEN** the owner opens Settings on a 390 px screen and then a page
- **THEN** the rows have lines and no values, and the back row's line runs from edge to edge

### Requirement: CON-238 Rows in a box have lines
Rows inside a settings box (`.set-box`) SHALL be split by 1 px `--line` lines. The Manage project button in General SHALL be a
small (32 px) filled button.

#### Scenario: General
- **WHEN** the owner opens Settings → General
- **THEN** every row of the box after the first has a 1 px top line, and Manage project is 32 px high and filled

### Requirement: CON-239 One grid of AI account cards
Settings → AI accounts SHALL show every Claude account, and every Codex account (when Codex is installed) in one grid of cards,
in the owner's order of each provider (CON-303); the machine's own sign-in (`pc`) is never a card (CON-302). The grid SHALL be
one radio group: a tap on a card SHALL make it the one default for new conversations, of either provider (CON-321). There SHALL be no "Codex
accounts" row; the old Codex address SHALL open AI accounts.

#### Scenario: Card content
- **WHEN** the owner looks at a card
- **THEN** it shows the provider icon, name, "Provider · id", the note, Edit and Remove, a pill "Default" only on the one default, and the 5-hour and weekly bars with "Resets in …": used on both engines (CON-332), or why there are none

#### Scenario: Two providers
- **GIVEN** Claude accounts pc and work (the default), Codex accounts pc, side and gm
- **WHEN** the owner opens AI accounts
- **THEN** three cards share one grid (work, side, gm), only work carries the Default pill, and a tap on side makes it the one default

### Requirement: CON-240 The accounts head
The head SHALL be one grey outline tag "Default for new conversations" at the start and one Add AI account button at the end,
on one centre line. There SHALL be no refresh button and no long explanation.

#### Scenario: The head
- **WHEN** the owner opens AI accounts
- **THEN** the head has the grey tag and one button

### Requirement: CON-241 Add AI account is a card under the grid
Add AI account SHALL open a card under the grid: Provider on top, then the numbered steps of that provider (CON-456, CON-458).
The fields are in the steps, in two columns: Name (id) and Display name, Note across; for Claude the token, for Codex the
connection method (ChatGPT sign-in or API key) and the key. Edit SHALL open the same kind of card. Only one of the two SHALL be
open.

#### Scenario: Provider
- **WHEN** the owner opens Add AI account and picks Codex
- **THEN** the token field is hidden and the connection method shows

### Requirement: CON-242 A note on the quotas
AI accounts SHALL end with a note that quotas use the 5-hour and weekly windows, that Claude shows what is used and Codex
what is left, that they are separate from the context ring and the token history, and that open conversations keep their
own account.

#### Scenario: The note
- **WHEN** the owner opens AI accounts
- **THEN** the note stands under the grid and the forms

### Requirement: CON-244 Token history filters are labelled chip rows
The Token history page SHALL show its filters as chip rows, one per filter (range, engine, and the app when there is more
than one), each under or beside its own small label. No other text SHALL stand between the filters and the stats.

#### Scenario: Three rows
- **GIVEN** history with two apps
- **WHEN** the owner opens Token history
- **THEN** three labelled chip rows show, and the page text contains no "null" or "undefined"

### Requirement: CON-245 Devices and Language have no extra text
Devices SHALL NOT show a line under its title. Language SHALL NOT end with a paragraph, its dictation row SHALL have no icon,
and its sections SHALL be named "Interface language" and "Dictation" (Persian «زبان رابط کاربری» and «ورودی صوتی»).

#### Scenario: Language page
- **WHEN** the owner opens Language in Persian
- **THEN** the sections are «زبان رابط کاربری» and «ورودی صوتی» and no closing paragraph shows

### Requirement: CON-246 Console hero and maintenance buttons
The Console page hero SHALL be named "Console" («کنسول»). Restart and Hard refresh SHALL each have an icon.

#### Scenario: Maintenance
- **WHEN** the owner opens the Console page
- **THEN** the hero says "Console" («کنسول») and the Restart and Hard refresh buttons each hold an icon

### Requirement: CON-232 Threads run at the same time or one by one
Threads SHALL always be possible: the main session is always told the thread rule, and its `[[console:thread]]` and
`[[console:control]]` lines always work. The switch `threads` only sets how many threads work at once: on, up to
`thread_max`; off, exactly one, the others queued in the order of CON-143. The resume (CON-228) uses the same places.
A saved `threads: false` keeps its value and means one by one.

#### Scenario: Off still makes threads
- **GIVEN** `threads` is off
- **THEN** the main session's system prompt has the thread rule and a handed task starts a thread

#### Scenario: One by one
- **GIVEN** `threads` is off and `thread_max` is 3
- **WHEN** the main session hands `A` and `B`
- **THEN** `A` works and `B` stays queued until `A` ends, then `B` starts

#### Scenario: Together
- **GIVEN** `threads` is on and `thread_max` is 3
- **WHEN** the main session hands `A` and `B`
- **THEN** both work at once

### Requirement: CON-247 The threads chip counts only the threads at work
The number on the threads chip above the main chat's message box SHALL be only its threads at work or waiting their
turn: starting, working, waiting for a permission, with a question, paused by a usage limit, queued, or blocked by
another thread. Done, cancelled, stopped and failed threads SHALL NOT count. The chip SHALL say "N active threads"
("1 active thread" for one), and just "Threads" when none is at work. The threads panel and column SHALL still list
and count every thread.

#### Scenario: One thread at work of nineteen
- **GIVEN** a main chat with nineteen threads: one working, the rest done, cancelled, stopped or failed
- **WHEN** the owner opens it
- **THEN** the chip says "1 active thread", and its panel lists all nineteen

#### Scenario: Queued and asking threads
- **WHEN** one more thread is queued, one asks a question and one is blocked by another
- **THEN** the chip says "4 active threads"

### Requirement: CON-248 Words sit on the middle of a control
On every console screen the words of a button, chip, tab and badge SHALL sit on the middle of the control's content box, within 10% of the font size (at least 1.5 px): Latin words by the ink of their letters, Persian words by their line, in both languages.

#### Scenario: Every settings page in Persian at 320 px
- **WHEN** each console screen is open in Persian or English, at 320, 768 or 1280 px
- **THEN** no button, chip, tab or badge has its words off its middle

### Requirement: CON-249 Nothing overlaps
No text, icon, badge or button on a console screen SHALL overlap another that is not part of it. A long title wraps or ends in an ellipsis; badges and actions move to their own row only when needed, and never cover or move the title.

#### Scenario: A long mixed title with six PR badges
- **GIVEN** a chat whose title mixes Persian and English and that has six PR badges
- **WHEN** the chat list is open at 320 px
- **THEN** the title, the badges and the actions do not overlap

### Requirement: CON-250 Nothing is cut or off the screen
No words on a console screen SHALL be cut without an ellipsis, no piece SHALL lie outside the screen unless it is in a box that scrolls sideways, and no page SHALL scroll sideways.

#### Scenario: A title with no space
- **GIVEN** a chat title of 80 letters with no space
- **WHEN** the chat list is open at 320 px
- **THEN** it ends in an ellipsis inside its card and the page does not scroll sideways

### Requirement: CON-251 Full access never asks
A chat the console opens by itself SHALL run on the PC's default permissions (`main_mode`), never on `default`; a
thread keeps its own (CON-204). On Full access (`bypassPermissions`) the console SHALL allow every tool request at once
and SHALL NOT show a permission card. The deny rules and the folder policy SHALL still apply; questions (CON-132) stay.

#### Scenario: Opened by the console
- **GIVEN** the PC's permissions are Full access and a session with no open chat
- **WHEN** the console tells that session something
- **THEN** its Claude starts with `--permission-mode bypassPermissions`

#### Scenario: A Bash command on Full access
- **GIVEN** a chat on Full access
- **WHEN** Claude asks to run Bash
- **THEN** it is allowed at once and no Allow / Deny card shows

#### Scenario: A denied read stays denied
- **GIVEN** a chat on Full access
- **WHEN** Claude asks to read a file outside the project
- **THEN** it is denied by the policy

### Requirement: CON-252 Dialogs stay inside the safe area
On a phone every console dialog SHALL start under the status bar and notch (`--safe-top`: the top inset, 16px more in
the iPhone home-screen app, as CLI-128) and SHALL end above the home bar and the console's bottom bar, 12px clear of
both; a taller one SHALL scroll inside. One shared rule on `dialog.modal` SHALL do it for every dialog.

#### Scenario: Project settings on an iPhone
- **GIVEN** an iPhone 15 with a 75px top inset and a 34px home bar, in English or Persian
- **WHEN** the owner opens a project's settings, or any dialog (a question, New project, threads) with tall content
- **THEN** its top is at least 87px from the screen's top and its bottom at least 12px above the bottom bar

### Requirement: CON-253 The words of a console control sit in its middle
The words of every console control with text (select, button, chip, badge, pill, tab, row, account and model chip)
SHALL sit in the middle of its box, top to bottom, within 1 px, in English and Persian, on a phone and a computer. A
single-line select SHALL have an even `padding-block` worked out from its height and line.

#### Scenario: The Device type select
- **WHEN** Settings › Devices › Add a device opens on a phone or a computer, in English or Persian
- **THEN** the words of Device type, put where WebKit draws them (under the top border and padding, one line high),
  are at most 1 px from the middle of the box

#### Scenario: Every page
- **WHEN** each console page and an open chat are shown at 390 and 1280 px wide, in English and Persian
- **THEN** no control with one line of words has them more than 1 px from its middle

#### Scenario: The check names a bad control
- **WHEN** a select gets `padding-block: 0` and a 44 px height, or a button 6 px of top padding
- **THEN** the check names it

### Requirement: CON-254 The main chat's header shows its state after the name
A project's main chat SHALL have no grey line under its name. Its state dot (green when ready, orange while thinking, red
at a usage limit; its state in words as its tooltip) SHALL sit on the name's line, right after the name. The name's
vertical centre SHALL be the project tile's centre, within 1 px. RTL SHALL mirror LTR.

#### Scenario: A main chat on a phone
- **WHEN** the owner opens a project's main chat on a 390 px screen in Persian
- **THEN** the header shows the tile, the project's name and the dot after it on one line, with no "Main chat · Persistent"
- **AND** the name's centre is the tile's centre

### Requirement: CON-255 A row's button sits under its words
A settings row whose words (its name and note) share the line with an action button SHALL put the button under the words, at the start side of the words and as wide as its own words, so the words take the whole row. Under 600 px every row with a control (a choice, a number, a button) SHALL do the same; a switch SHALL stay beside its name. A busy button (Check for update showing its step) SHALL keep its height and SHALL NOT change the width of the words.

#### Scenario: Check for update on a phone
- **GIVEN** Settings › Console is open at 390 px, in English or Persian
- **WHEN** the owner presses Check for update and it shows the download
- **THEN** in Restart, Hard refresh and Check for update the button lies under the words and starts where they start
- **AND** the words are at least 60% of the row and keep the same width as before the press, and the button keeps its height

### Requirement: CON-266 The top of the Plugins page is aligned
Settings › Plugins SHALL show the project, the count of plugins on and Add custom plugin in one toolbar on one centre line, the project at the start and the rest at the end, on the plugin cards' start and end edges. Under 600 px the project SHALL take a full row, the count at the start edge and Add custom plugin at the end edge of the next row. The line under the toolbar SHALL start on the cards' edge. Persian SHALL mirror English exactly.

#### Scenario: A phone in Persian
- **GIVEN** Settings › Plugins is open at 390 px in Persian with two projects
- **WHEN** the page is drawn
- **THEN** the project picker spans the toolbar, the count touches its right edge and Add custom plugin its left edge, within 1 px
- **AND** the toolbar, the line under it and the cards share both edges within 1 px

### Requirement: CON-267 Turning a plugin off asks first
Turning a plugin's switch off on the Plugins page SHALL first ask in Dalan's own box and SHALL say what happens to its data, as the agent's off steps do it (for example OpenSpec deletes its skills and commands and keeps the `openspec` folder; a Claude plugin deletes nothing). The confirming button SHALL be red only when files are deleted. Cancel or Escape SHALL leave the plugin on and send nothing.

#### Scenario: OpenSpec off, then cancelled
- **GIVEN** OpenSpec is on for a project
- **WHEN** the owner turns its switch off
- **THEN** a box says its skills and commands are deleted and the openspec folder stays, with a red Turn off
- **AND** Cancel closes the box, the switch is on again and no request is sent

### Requirement: CON-268 A plugin's own buttons
Settings › Plugins SHALL draw each button a project tool lists (`actions`, while it is on) as a small button on its
card, busy while its job runs, a failure as one line. Codebase Memory SHALL have Reindex, which runs `index_repository`
on each folder of the project. A project SHALL NOT have two index runs at once.

#### Scenario: Reindex from the card
- **GIVEN** Codebase Memory is installed and on for project x
- **WHEN** the owner presses Reindex on its card
- **THEN** the console runs `index_repository` with x's folder once
- **AND** a second press while it runs is refused and runs nothing more

### Requirement: CON-269 Auto reindex after threads finish
A project tool MAY have its own switches (`options`: id and on), drawn under its card's text. Codebase Memory SHALL
have "Auto reindex after threads finish", on by default and kept per project in `reindex_auto_off`. The run of
CON-115 SHALL start only when no thread of the project is starting, working or waiting, and SHALL NOT start while the
switch is off.

#### Scenario: A thread still works
- **GIVEN** a thread of project x works and a turn in x changed files
- **WHEN** `reindex_delay` passes
- **THEN** nothing is indexed until the thread is done, then x is indexed once

#### Scenario: Switch off
- **GIVEN** the owner turned "Auto reindex after threads finish" off on x
- **WHEN** a turn in x changes files
- **THEN** nothing is indexed, and Reindex still works

### Requirement: CON-270 A project's plugins from its settings
The plugins row of a project in Settings › Projects SHALL turn a plugin off only after the ask of CON-267, and SHALL
have a "Manage plugins" button that opens Settings › Plugins with that project chosen.

#### Scenario: Off from the project's row
- **GIVEN** OpenSpec is on for project x
- **WHEN** the owner taps its chip in x's plugins row
- **THEN** the same box as on the Plugins page asks first, and Cancel leaves it on

### Requirement: CON-271 A Claude chat lists the Codex accounts
While Codex is on, a Claude chat's account menu SHALL list the Codex accounts last, under "Codex (GPT)", each with the
code icon, its name and its 5-hour and weekly windows of quota used (CON-332), or "not signed in". A pick SHALL move the
chat to Codex on that account and SHALL show as done only when the console's state says so (CON-95). While Claude
answers, a pick SHALL change nothing.

#### Scenario: Move a chat to Codex
- **GIVEN** an idle Claude chat and a Codex account `gpt`
- **WHEN** the owner opens the chat's account menu and taps `gpt` under "Codex (GPT)"
- **THEN** the rings wait with a skeleton, the console gets the Codex account and the engine, and the chat goes on with Codex on `gpt`
- **AND** new sessions still start on the app's default

#### Scenario: While Claude answers
- **GIVEN** a Claude chat while Claude answers
- **WHEN** the owner taps a Codex account
- **THEN** an error says to stop the answer first and the chat stays on Claude

### Requirement: CON-256 Only the logo and the name hover
In the app header only the logo and the app's name ("Console vX.Y.Z") SHALL react to the pointer (hover, the logo's
turn, the press that opens the chat). The link SHALL be as wide as its words, left to right in both languages; the rest of
the bar SHALL be empty space.

#### Scenario: The pointer on the empty bar
- **GIVEN** the console at 390 px or 1280 px, in English or Persian
- **WHEN** the pointer rests on the bar between the name and the usage button
- **THEN** the logo does not turn, and the link ends where the version ends
- **AND** on the name the logo turns

### Requirement: CON-257 A thread's box and header line up with its main session's
A thread's message box and header SHALL have the sizes of its main session's: beside it on a computer (CON-153, a narrow
pane) the two message boxes SHALL share their top, bottom and height and their send buttons one centre line, and the two
headers one height; on a phone a thread SHALL keep the box and header its main session had. A thread's title and its
header buttons (Back or ✕, its state, ⋯) SHALL sit on the header's vertical middle.

#### Scenario: A thread beside its main session
- **GIVEN** a main session at 1280 px with a thread open beside it
- **THEN** both message boxes share top and bottom within 1 px, both headers have one height, and the thread's title is on its header's middle

### Requirement: CON-258 A thread's pull requests above its message box
Inside a thread its pull requests SHALL NOT show in its header. They SHALL show as clickable badges (each opens the pull
request) on the line above its message box, where a main session has its threads line; with none the line is hidden.

#### Scenario: A thread with two pull requests
- **GIVEN** a thread that made PR553 and PR554, at 390 px or beside its main session
- **THEN** its header has no badge and the line above its box has two badges that link to the pull requests

### Requirement: CON-259 Stopped threads that will not go on leave the panel
The threads panel and column SHALL NOT list (nor count) a stopped or failed thread whose pull requests are all merged
or closed, whose checklist is all done, or that has no stopped or failed task to continue. The Stopped group SHALL be
folded at first and, open, SHALL end with "Close all stopped" at its start side, which closes each thread's chat (its
history stays) and keeps it out of the panel in this browser until it changes again.

#### Scenario: Three finished and one half-done stopped thread
- **GIVEN** stopped threads: one never started, one with its PR merged, one with every step done, one half done
- **WHEN** the threads panel opens
- **THEN** Stopped is folded with the count 1, and open it lists only the half-done one
- **WHEN** the owner presses Close all stopped
- **THEN** the console is asked to close it, the group is gone and a toast says so; a new task shows it again

### Requirement: CON-275 The console's menus stay in place while the content scrolls
On a computer the console's dock, its header and the Settings side menu SHALL keep their place on the screen while the
content scrolls; only the content area SHALL scroll. The Settings side menu SHALL be as tall as the visible part of the
view. No script focus or scroll SHALL move the area that holds the views. A phone SHALL keep its bottom bar and the
one-column Settings, in both directions.

#### Scenario: Scroll a long Settings section
- **GIVEN** the console on a 1280×800 screen, in English or Persian, on a long Settings section
- **WHEN** the owner scrolls the section to its end
- **THEN** the section scrolls and the dock, the header and the Settings side menu stay where they were

#### Scenario: A script tries to scroll the views' area
- **GIVEN** the console on a computer
- **WHEN** a script sets the scroll of the area that holds the views
- **THEN** it stays at the top, so a view's own header never moves away

### Requirement: CON-272 Summarize and clear a chat
An idle Claude chat SHALL have a round "Summarize and clear" button beside the context ring. A press SHALL ask first,
then send Claude a `/compact` that keeps the threads (CON-135) and asks for three short lists, with one muted line
"Summarizing the chat…" and a busy button. When done, the chat SHALL show nothing from before it, live or reopened,
in the same session. A failed compact SHALL change nothing.

#### Scenario: Clear
- **GIVEN** an open main session with messages
- **WHEN** the owner presses Summarize and clear and confirms
- **THEN** the chat says "Summarizing the chat…", then shows only the summary block, and the session id is the same
- **AND** opened again, the chat shows the summary block first and nothing from before it

#### Scenario: Cancelled
- **GIVEN** an open chat
- **WHEN** the owner presses Summarize and clear and then Cancel
- **THEN** nothing is sent and the chat stays as it was

### Requirement: CON-273 A message waits for the summary
A message the owner sends while a chat is summarized (CON-272) SHALL wait in the console and go to Claude right after,
in the cleaned chat. Its text SHALL stay in the box with a busy send button until it goes; a reload SHALL NOT lose it.

#### Scenario: A message while it runs
- **GIVEN** a chat being summarized
- **WHEN** the owner sends "next step"
- **THEN** it stays in the box, and goes to Claude right after the summary, under the summary block

### Requirement: CON-274 The summary block
After a clear (CON-272) the chat SHALL start with one summary block, not a message bubble. Its first part SHALL be built
by the console from thread data: one line per thread with its title, state, a link that opens it, and its PR number and
version when known; over 30 lines the oldest done threads SHALL fold into a closed section. Its second part SHALL be
Claude's three short lists: open or waiting tasks, owner decisions that still apply, unanswered questions.

#### Scenario: Threads and lists
- **GIVEN** a main session with the done thread "Fix login" (PR 547, v2.134.0) and a working thread "New page"
- **WHEN** it is summarized and cleared
- **THEN** the block shows "Fix login" done with "PR 547 · v2.134.0" and "New page" working, each opening its thread
- **AND** under them Claude's open tasks, decisions and questions

#### Scenario: Many threads
- **GIVEN** a main session with 40 threads, 35 of them done
- **WHEN** its summary block shows
- **THEN** the old done threads are in a closed section and at most 30 lines show

### Requirement: CON-276 A message's actions with a mouse
With a mouse, a chat message SHALL show a toolbar (Reply, Copy message, More) at its end while hovered, never on its
words (CON-288). A right click, or More, SHALL open a menu: Reply (as CON-155), Copy message (words as read), Copy as
Markdown (text as written), a line, then Delete message in red. A touch screen SHALL show neither.

#### Scenario: Copy as Markdown
- **GIVEN** an answer "The **tests** pass." on a computer
- **WHEN** the owner right-clicks it and picks Copy as Markdown
- **THEN** the clipboard holds `The **tests** pass.`, and Copy message would give `The tests pass.`

#### Scenario: A phone
- **GIVEN** a chat on a phone
- **WHEN** the owner touches or long-presses a message
- **THEN** no toolbar or message menu shows and the pull to reply still works

### Requirement: CON-277 Delete a message, and a message held at the limit
A message sent while the account is at its limit SHALL be held, marked "Queued", and sent when the limit resets. Delete
SHALL ask first; on a held message it SHALL remove it from the queue (`unqueue`) so the AI never gets it; on a message
that ran it SHALL only hide it in this browser and say the session's history keeps it.

#### Scenario: Delete a held message
- **GIVEN** a chat whose account hit its limit until 14:30, and two messages sent after it
- **WHEN** the owner deletes the first one and confirms
- **THEN** it leaves the chat; at 14:30 the second one is sent and the first one never is

#### Scenario: Delete a message that ran
- **GIVEN** an answer Claude gave
- **WHEN** the owner deletes it and confirms
- **THEN** it leaves this chat in this browser, also after a reload, and the session's history keeps it

### Requirement: CON-278 A local Codex gateway that is off
Before a Codex turn, when the `config.toml` of the account's Codex folder picks a `model_provider` whose `base_url` is a
loopback address and nothing accepts a connection there, the console SHALL run that turn with `-c model_provider="openai"`,
SHALL show one info notice that names the gateway, and SHALL write `codex_gateway_off` to the audit log. A gateway that
answers, or one on another host, SHALL be used as set.

#### Scenario: The gateway is off
- **GIVEN** `model_provider = "caveman"` with `base_url = "http://127.0.0.1:8787/chatgpt"` and nothing on port 8787
- **WHEN** the owner sends a message in a Codex chat
- **THEN** Codex runs with `model_provider="openai"`, answers, and the chat shows a grey line naming `caveman (127.0.0.1:8787)`

#### Scenario: The gateway runs
- **GIVEN** the same config and the gateway listens on port 8787
- **WHEN** the owner sends a message
- **THEN** Codex runs as set, through the gateway, with no notice

### Requirement: CON-279 A Codex account's own models list
A named Codex account's folder SHALL keep its own `models_cache.json`: it SHALL never be linked to the PC's Codex folder,
and a link left by an older console SHALL be removed before the next run.

#### Scenario: A link from an older console
- **GIVEN** an account folder whose `models_cache.json` links to `~/.codex/models_cache.json`
- **WHEN** a Codex turn starts on that account
- **THEN** the link is gone, the PC's file is unchanged, and the other entries stay linked

### Requirement: CON-280 A Codex failure in one short line
A failed Codex turn SHALL show one short red line: a request that never reached its address SHALL say "cannot reach <address>
(is it running?)"; the same error SHALL NOT show twice; Codex's log lines on stderr SHALL NOT show. On `turn.failed` the
console SHALL end the turn at once, so the chat is free for the next message.

#### Scenario: The address does not answer
- **GIVEN** Codex reports "stream disconnected before completion: error sending request for url (http://127.0.0.1:8787/chatgpt/responses)"
- **WHEN** the turn fails
- **THEN** the chat shows only "Codex: cannot reach http://127.0.0.1:8787 (is it running?)" and the next message is sent, never "still answering"

### Requirement: CON-281 Claude Code and Codex on this PC
The console SHALL say whether Claude Code and Codex are on this PC, where and in which version (`GET /api/programs`,
`console programs`), with the same lookup that runs them. The Accounts page SHALL list each one found with its
version, but not while the steps of the first account are open (CON-456), where a missing one is a step.

#### Scenario: Claude Code found
- **GIVEN** Claude Code 2.1.400 in `~/.local/bin`
- **WHEN** the owner opens Settings › Accounts
- **THEN** a row shows "Claude Code", "2.1.400" and its path

### Requirement: CON-282 Install a missing program with its official installer
When Claude Code or Codex is missing, the console SHALL show a box with the exact line its official installer runs, an
Install button and the official download page: on the home page for Claude Code, on the Accounts page and in its add
form for the picked one. The installer SHALL run only on Install, as the user, in the user's folder, never with sudo; its
address SHALL be a setting changed only on the PC (`console installer`, https or file).

#### Scenario: Install Claude Code
- **GIVEN** a PC without Claude Code
- **WHEN** the owner presses Install on the home page
- **THEN** `curl -fsSL https://claude.ai/install.sh | bash` runs, and once it ends Claude Code is found with its version

#### Scenario: Nothing runs by itself
- **GIVEN** a PC without Claude Code
- **WHEN** the owner only opens the page
- **THEN** no installer runs

### Requirement: CON-283 When it cannot install, say why; then go on
When the installer cannot run here (Windows, no curl) or fails (offline, no permission), the box SHALL say why in one
plain sentence and keep the download page button. An add form that waited for the program SHALL go on by itself once the
install found it.

#### Scenario: Offline
- **GIVEN** a PC with no internet and no Codex
- **WHEN** the owner presses Install
- **THEN** the box says it could not reach the internet, and the download page stays

#### Scenario: The account goes on
- **GIVEN** an add form for a Codex account on a PC without Codex
- **WHEN** the owner presses Install in the form and it ends well
- **THEN** the form sends the account without another press

### Requirement: CON-284 Update a program
A found program SHALL have Update: `claude update` for Claude Code, and its official installer again for Codex.

#### Scenario: Update Claude Code
- **GIVEN** Claude Code on this PC
- **WHEN** the owner presses Update
- **THEN** `claude update` runs and a toast says the version

### Requirement: CON-285 The owner reacts to an answer
With a mouse, an answer's toolbar SHALL start with a smiley that opens one row of quick picks (👍 ❤️ 🎉 👀 🚀 🙏). A pick
SHALL show as a chip under the answer; a click on the chip SHALL take it back. The console SHALL keep the reactions with
the session and give them back with its history; only the quick picks are kept. Copy message SHALL never copy a chip.

#### Scenario: React and take it back
- **GIVEN** an answer "They pass." on a computer
- **WHEN** the owner presses its smiley and picks 👍
- **THEN** a 👍 chip shows under the answer, and a reload of the chat shows it again
- **WHEN** the owner clicks the chip
- **THEN** it is gone, also after a reload

### Requirement: CON-286 Claude reacts to the owner's message
The console SHALL tell Claude it may put `[[console:react <emoji>]]` (a quick pick) in its answer. The console SHALL strip
every such marker from the shown text, live and in the history, and show the last valid one as a chip under the owner's
message before that answer. A marker with another emoji SHALL be stripped and ignored. It SHALL never start a turn.

#### Scenario: Claude reacts
- **GIVEN** the owner wrote "Please check the tests"
- **WHEN** Claude answers "They pass. [[console:react 🎉]]"
- **THEN** the answer shows "They pass." and a 🎉 chip shows under the owner's message

### Requirement: CON-287 A step not started is an empty circle
In a thread's checklist (CON-161) a step not started SHALL show an empty circle: a solid `--muted` ring with no icon,
like Claude Desktop's to-do list. A done step keeps its tick and a running step its turning ring.

#### Scenario: Pending step
- **GIVEN** a thread whose checklist has a step not started
- **WHEN** its card or the top of its own chat shows the checklist
- **THEN** that step's mark is a solid empty ring with no icon

### Requirement: CON-288 The message toolbar never covers the words
The hover toolbar of a message (CON-276) SHALL sit above the message's top edge at its inline end, mirrored in Persian,
for the owner's message and the answer. When the list's top would cut it, it SHALL sit under the message's bottom edge;
only when neither edge is in view, at the visible top inside the message. It SHALL stay open while the mouse moves from
the message onto it.

#### Scenario: A message in the middle
- **GIVEN** a chat with several messages on a computer
- **WHEN** the owner hovers an answer with room above it
- **THEN** the toolbar's bottom edge is at the answer's top edge and none of its words is covered

#### Scenario: The first message
- **GIVEN** the first message at the very top of the list
- **WHEN** the owner hovers it
- **THEN** the toolbar sits under the message, inside the list

### Requirement: CON-289 The current thread's line opens that thread
Above a main session's message box, the line of the first thread at work SHALL be exactly as wide as the message box and
SHALL mirror in Persian (mark at the start, title, "and N more", an arrow at the end). A tap on it SHALL open that
thread, never the threads list; only the Threads chip SHALL open the list. A thread that is not at work SHALL have no
line, and with no thread at work the line SHALL NOT show (the chip stays, CON-216).

#### Scenario: Open the thread at work
- **GIVEN** a main session with one working thread "Pay page", one done and one stopped
- **WHEN** the owner taps the line "Pay page" above the message box
- **THEN** the thread "Pay page" opens and the threads list stays closed

#### Scenario: Persian and width
- **GIVEN** the console in Persian on a phone
- **THEN** the line has the message box's edges, its mark on the right and its arrow on the left

#### Scenario: Every thread ended
- **WHEN** the last thread at work is done
- **THEN** the line is gone and only the Threads chip shows

### Requirement: CON-290 The GPT models of the Codex accounts
Codex's models SHALL be "default", then each signed-in Codex account's, then the custom ones. An account's models SHALL be those last
read from it (CON-551) and those its own `models_cache.json` got later or before a first read (visibility `list`, in Codex's order, each
once, only safe names). A new console's own custom models SHALL count only until a good read, unless the owner saved them. The
chat's model menu SHALL group every engine that is on (Claude, then Codex), then the local models.

#### Scenario: Two Codex accounts
- **GIVEN** this PC's Codex lists gpt-6.2-sol and hides gpt-reserve, and the account gm lists gpt-6.2-sol and gpt-6-luna
- **WHEN** the page reads the state
- **THEN** Codex's models are default, gpt-6.2-sol and gpt-6-luna

#### Scenario: The menu of a Claude chat
- **GIVEN** Codex is installed and on
- **WHEN** the owner opens the model menu in a Claude chat
- **THEN** it shows the Claude group and the Codex group with "GPT-6.2-sol"

### Requirement: CON-291 The model decides the engine
A GPT (Codex) model SHALL run on Codex with the chat's Codex account; a Claude or local model SHALL run on Claude with its
Claude account; "default" keeps the engine. The page SHALL move the chat when the picked model is of the other engine, and
the console SHALL apply the same rule to a chat it opens, a config message and a thread's setup.

#### Scenario: A GPT model in a Claude chat
- **WHEN** the owner picks GPT-6.2-sol in a Claude chat
- **THEN** the chat goes on with Codex on its Codex account, with gpt-6.2-sol

#### Scenario: A Claude model in a Codex chat
- **WHEN** a config message asks for claude-opus-5-5 in a Codex chat
- **THEN** the chat goes on with Claude on its Claude account

### Requirement: CON-292 Codex without a network says so
A Codex error that names no address ("Reconnecting... waiting for network", "error sending request") SHALL show one red
line: "Codex: cannot reach the model's server: check this PC's network, DNS, proxy or VPN".

#### Scenario: No network
- **GIVEN** Codex reports "Reconnecting... waiting for network (Connection failed: error sending request)"
- **WHEN** the turn fails
- **THEN** the chat shows only that line

### Requirement: CON-293 A long message stays above the phone keyboard
While a phone keyboard is open, the chat's message box SHALL take at most the room left above the keyboard after the
header, the photo tiles, the reply bar and the box's tools (and at most 25% of the visible height, CON-49), never less
than one line. Past that the text SHALL scroll inside the box, and the line with the caret SHALL always be inside it. The
box SHALL fit again when a photo is added or removed and when the visible part of the screen moves or changes size.

#### Scenario: A photo and thirty lines on a small iPhone
- **GIVEN** a chat on a phone with a photo attached and thirty lines in the box
- **WHEN** the keyboard leaves 290 px and iOS pans the view down by 120 px
- **THEN** the photo, the box and the send button are inside the visible part, the box is at least one line high, it scrolls inside, and the last line shows

#### Scenario: The caret in the middle
- **GIVEN** the same box, scrolled to its end
- **WHEN** the caret moves to line 12 and the box fits again
- **THEN** line 12 is inside the box

### Requirement: CON-296 Codex chats are sessions
A chat begun on Codex SHALL take its Codex thread id as its session id. The session list SHALL include this PC's Codex
sessions, read from Codex's own rollout files, with engine "codex" and the GPT model, but not Codex's sub-agents or a Codex
thread under a Claude session. Opening one SHALL resume the same Codex thread, also after a console restart.

#### Scenario: A Codex chat after a restart
- **GIVEN** the owner wrote "keep me in the list" in a new Codex chat in the project work
- **WHEN** the console restarts and the owner opens the session list
- **THEN** the chat is listed with engine codex, its GPT model and the project work
- **AND** opening it and sending "again" runs `codex exec … resume <its id>`

#### Scenario: A Codex session of the terminal
- **GIVEN** Codex in the terminal wrote a session and a sub-agent in the work folder
- **WHEN** the owner opens the session list
- **THEN** the session is listed with the app codex, and the sub-agent is not

### Requirement: CON-294 The model menu lists only the models that are on
The chat's model menu (main chat and thread) SHALL read the models again each time it opens and list only the models that
are on in ⚙︎ Settings → Models (Claude, Codex, local). A chat already on a model turned off later SHALL keep it as its
current pick only. A part's "All on" or "All off" SHALL keep the other part's offs.

#### Scenario: A model turned off on another device
- **GIVEN** the page loaded while gpt-5.6-luna was on, and then it was turned off on another device
- **WHEN** the owner opens the model menu
- **THEN** the menu does not list gpt-5.6-luna

### Requirement: CON-297 The console never runs a model that is off
The console SHALL refuse a pick of a model that is off: the chat keeps its own model and shows "<model> is off in Settings ›
Models". A new chat with an off model SHALL start on the engine's strong model (CON-419), and a thread on the engine's
own default.

#### Scenario: A stale page picks an off model
- **GIVEN** gpt-5.6-luna is off
- **WHEN** a config message asks for gpt-5.6-luna in a chat on claude-opus-5-5
- **THEN** the chat stays on claude-opus-5-5 and shows "gpt-5.6-luna is off in Settings › Models"

#### Scenario: A new thread with an off model
- **GIVEN** gpt-5.6-luna is off
- **WHEN** a new chat opens with gpt-5.6-luna
- **THEN** it never runs gpt-5.6-luna

### Requirement: CON-295 A new model of an engine comes on by itself
A model the engine starts to offer (a signed-in Codex account's `models_cache.json`, CON-290; Claude's list of this
console version) SHALL show in ⚙︎ Settings → Models at once and SHALL be on. A model the owner turned off SHALL stay off,
and a custom model the owner removed SHALL stay off, even when the engine offers it later.

#### Scenario: Codex offers a new model
- **GIVEN** gpt-6.2-sol is off and Codex's cache lists only gpt-6.2-sol
- **WHEN** Codex's cache later also lists gpt-6.4-nova
- **THEN** gpt-6.4-nova is listed and on, and gpt-6.2-sol stays off

#### Scenario: A removed custom model
- **WHEN** the owner removes the custom model gpt-x and Codex later offers gpt-x
- **THEN** gpt-x is listed but off

### Requirement: CON-299 The Codex quota is read from Codex
The console SHALL read each signed-in Codex account's 5-hour and weekly quota from `codex app-server` (stdio JSON lines:
initialize, initialized, account/rateLimits/read) on the account's own sign-in (CON-62). It SHALL never ask a model, sign
in, reset or read Codex's session files for it. `GET /api/codex-usage` SHALL give each account's `five_hour` and
`seven_day` as `{used, resets_at}`, or a short error code; never Codex's message, a token or a path.

#### Scenario: One read, in order, on the account's own sign-in
- **GIVEN** this PC's Codex and the account `qa`
- **WHEN** the page asks for the Codex quotas
- **THEN** each runs `codex app-server` once, `qa` with its own `CODEX_HOME` and file sign-in, and sends initialize, initialized, then account/rateLimits/read
- **AND** no model is asked and every app-server it started has ended

#### Scenario: The windows of the general Codex limit
- **GIVEN** an answer with another limit first and the codex limit's windows the other way round
- **WHEN** the console reads it
- **THEN** the 300-minute window is `five_hour`, the 10080-minute one `seven_day`, both from the codex limit, and `resetsAt` seconds become the reset time

### Requirement: CON-300 Codex quota reads are kept and stay apart
A read SHALL be kept `codex_usage_ttl` seconds, one at a time per account and two accounts at once, and SHALL end with its
process after `codex_usage_timeout` seconds. A failed read SHALL keep the last good numbers of the same sign-in, marked
stale with their time. A read that ends after its account was removed or signed in again SHALL be dropped. A window past
its reset SHALL be read again.

#### Scenario: A failure stays apart
- **GIVEN** an account whose Codex does not answer and another one that answers
- **WHEN** the page asks for the Codex quotas
- **THEN** the answering account shows its numbers at once, and the other one, after the timeout, its last numbers marked stale

#### Scenario: Signed in again during a read
- **GIVEN** a read of `qh` under way
- **WHEN** the owner removes `qh` and adds it again
- **THEN** the late read is dropped and `qh` shows the numbers of its new sign-in

### Requirement: CON-301 A Codex quota shows what is used
A Codex window SHALL show the percent used, as the console gives it (CON-332), like a Claude window; the number, the bar,
its tooltip, `aria-valuenow` and `aria-valuetext` SHALL say the same, and the colour SHALL follow the percent used. A
window with no data SHALL never show 0. A row SHALL use the numbers of its own engine and name: `pc` may be a Claude and a
Codex account at once.

#### Scenario: The example of the request
- **GIVEN** the Codex account `gpt` with 4% used of its 5 hours and 1% of its week
- **WHEN** the owner opens the account menu of a Claude chat
- **THEN** the `gpt` row under "Codex (GPT)" shows 4% and 1% with their reset times

#### Scenario: Left, not used
- **GIVEN** Codex windows with 0, 20, 80 and 100 percent used
- **WHEN** the owner opens the menu
- **THEN** they show the percent used, never left: 0% (an empty bar), 20%, 80% in the warning colour and 100% (a full bar) in red
- **AND** a Claude window with 100% used shows 100%, a full red bar

### Requirement: CON-298 The terminal scrolls with the finger
On a touch screen a finger drag on the console's Terminal SHALL move it as far as the finger moves: one row for each
row's height, the rest kept for the next move, from the first pixel of the drag (the browser SHALL never take the drag
for the page). After the finger leaves, a flick SHALL keep scrolling at the speed of the drag's last 100 ms and slow down
by itself; a new touch SHALL stop it. A tap SHALL not scroll. A full-screen app (alternate screen) SHALL get one wheel
line per row moved.

#### Scenario: A slow drag
- **GIVEN** a terminal with 400 lines, at its end, on a phone
- **WHEN** a finger moves down 400 px slowly and stops before it leaves
- **THEN** the history moves back 400 px worth of rows, and a tap after it moves nothing

#### Scenario: A flick
- **GIVEN** the same terminal
- **WHEN** a finger flicks 240 px down in about 130 ms and leaves
- **THEN** the terminal keeps scrolling after the release, further than 240 px worth of rows, and then stops by itself

#### Scenario: A full-screen app
- **GIVEN** a full-screen app in the terminal
- **WHEN** a finger moves up 300 px
- **THEN** the app gets one scroll line for each row's height moved

### Requirement: CON-305 Threads by topic, not by message
The main session's built-in prompt SHALL tell it to make threads by topic and the code a task changes, never by
message: a message with several tasks SHALL be split by topic; tasks on one topic and code SHALL go to one thread; a
new task on the topic of a thread still at work SHALL go to it by its exact title (never to an ended one, CON-323); a
different topic SHALL get a new thread. The rule SHALL be part of the console, not only of the owner's memory.

#### Scenario: One message, two topics
- **GIVEN** a main session with threads on
- **WHEN** the console starts it
- **THEN** its system prompt holds the rule: threads by topic, not by message; split a message by topic; reuse the
  thread of the same topic by its exact title while it works; a different topic gets a new thread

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
A file from the message box SHALL go up in pieces of `upload_chunk_kb` (256); the console SHALL keep an unfinished upload in
memory for `upload_keep` seconds (600). The file SHALL stay in the box until it is sent or the owner presses ✕. After a
connection problem the page SHALL go on from the console's offset, without an end, after `upload_backoff` seconds (1), doubled
up to `upload_backoff_max` (30). Only a refusal of the file (HTTP 413, or 400 without `retry`) SHALL be final.

#### Scenario: A piece at another offset
- **WHEN** a piece's offset is not the size the console has
- **THEN** the console answers HTTP 409 with its own offset, adds nothing, and the page goes on from that offset

#### Scenario: The last piece
- **WHEN** the last piece lands
- **THEN** the answer is the same as a whole upload's (CON-54), and a whole upload in one request still works

#### Scenario: The line drops in the middle
- **GIVEN** a 600 KB file whose first piece landed
- **WHEN** the connection drops during the second piece and comes back
- **THEN** the page goes on from the first piece's end with a smaller piece, and the percent never goes back

#### Scenario: The piece landed but its answer was lost
- **WHEN** the page sends a piece again that the console already has
- **THEN** the console answers 409 with its offset and the page goes on from that offset

#### Scenario: Many failures
- **GIVEN** a pasted photo and a connection that fails eight times in a row (no answer, no byte moved for `upload_wait`
  seconds (90), 5xx or a page of the relay)
- **THEN** the tile stays with its photo and percent, a calm line beside it says "Waiting for the connection" with Try again, and there is no red line and no toast
- **AND** when the connection is back the photo goes up by itself

#### Scenario: Back online
- **GIVEN** an upload that waits 30 seconds for its next try
- **WHEN** the browser comes online, the page is shown again, the chat's stream is open again, or the owner presses Try again
- **THEN** it goes on at once

#### Scenario: The console lost the pieces
- **WHEN** the console was restarted or `upload_keep` has passed
- **THEN** it answers 409 with offset 0 and the page sends the file again from 0 by itself

#### Scenario: A very slow line
- **GIVEN** a piece that needs longer than `upload_wait` while its bytes still move
- **THEN** it is not cut

#### Scenario: Refused
- **WHEN** the console refuses a file (too big, type not accepted)
- **THEN** it is not tried again, its tile stays with the reason under it and ✕, and Send says to remove it first and sends nothing

#### Scenario: Out of tries
- **WHEN** a file pasted in the Terminal tab, which has no tile, fails `upload_tries` times (5) in a row
- **THEN** one toast says it did not upload

### Requirement: CON-306 An upload that goes quiet is dropped
The console SHALL wait at most `upload_read_timeout` seconds (30) for the next bytes of an upload's body, a piece or a
whole upload, then answer HTTP 400 "upload cut short" with `retry: true` and close the line. Nothing of that body SHALL count, so the next
try goes on from the last byte the console has (CON-304). The setting SHALL be changeable in `/api/settings` (1 to 3600).

#### Scenario: The network drops in the middle of a piece
- **GIVEN** an upload whose first piece landed and `upload_read_timeout` 2
- **WHEN** the second piece sends half its bytes and then nothing, with the line still open
- **THEN** after about 2 s the console answers 400 and closes the line
- **AND** a later piece gets 409 with the offset of the first piece, and the upload goes on from there and lands whole

### Requirement: CON-308 A phone's settings row lights up round
Under 50em a Settings row's highlight (hover, press, focus, the picked row) SHALL be a rounded `--radius-m` block in the
computer's colours, a little inside the row so its 1 px line stays whole, with no browser tap rectangle; the rows SHALL
keep their height, lines and edges (CON-237) in both directions.

#### Scenario: The owner taps Language on an iPhone
- **GIVEN** Settings on a 390 px screen, in English and in Persian
- **WHEN** a row is picked or the pointer is over it
- **THEN** its highlight has round corners and the computer's colour, the line under the row is still seen
- **AND** the row's own background stays clear and `-webkit-tap-highlight-color` is transparent

### Requirement: CON-309 The chat summary stays inside the screen
The summary block of a cleared chat (CON-274), its "older done threads" fold and every thread line SHALL fit the chat's
width from 320px up, in Persian and English, with no sideways scroll. A long title SHALL stay on one line and end with
"…"; the state icon at the start and the PR and state at the end SHALL always show, mirrored in Persian.

#### Scenario: Long titles on a phone
- **GIVEN** a cleared chat with 40 threads whose titles are longer than the screen, some Persian with English inside
- **WHEN** it is shown at 320px or 390px and the fold is opened
- **THEN** the block and every line end inside the screen, each title is cut with "…" and the page does not scroll sideways

### Requirement: CON-310 The local models stay last in the account menu
Every account menu of a chat (Claude or Codex) SHALL list the local models that are on, always last, after every online
account, under "Local models (Ollama)". With more than one, each SHALL have the grip (CON-303), moving it only among the
local models; the order SHALL be saved in `account_order.local` and used by the model menu and ⚙︎ Models too.

#### Scenario: Last, and ordered by the owner
- **GIVEN** a Claude chat with the accounts work and home, the Codex account gpt and the local models qwen3 and gemma4
- **WHEN** the owner opens the chat's account menu and presses ↓ on qwen3's grip
- **THEN** the rows are work, home, gpt, gemma4, qwen3; only `account_order.local` is saved; the model menu lists gemma4, then qwen3

#### Scenario: A Codex chat
- **GIVEN** a Codex chat and a local model that is on
- **WHEN** the owner opens its account menu and taps the local model
- **THEN** the model is the last row, and the chat goes back to Claude on it

### Requirement: CON-311 A Codex main session leads its threads
A project's main session that runs on Codex SHALL get the same orchestrator rule as on Claude (CON-122, CON-143 to
CON-147, CON-305), once with the console memory and again after it changes. The `[[console:thread]]` and
`[[console:control]]` lines of its answer SHALL be taken out of the text and handled as Claude's: each task queued on
its thread and shown as a card under the answer.

#### Scenario: Codex hands a task
- **GIVEN** threads are on and a project's main session runs on Codex
- **WHEN** the owner sends a message and Codex answers with a `[[console:thread]]` line
- **THEN** Codex's prompt held the orchestrator rule, the answer shows without the line with the thread's card, and the
  thread starts and ends

### Requirement: CON-312 A Codex chat's header shows its quota used
In a chat on Codex the header's account button SHALL show the Codex account's name, its two rings and both numbers
used (CON-332), each coloured by its percent used, like a Claude chat; its tooltip SHALL say "used". The console SHALL
read that quota while the button shows it. No data SHALL show "–", never 0.

#### Scenario: The owner's main chat runs on GPT
- **GIVEN** a chat on the Codex account `gpt` with 4% used of its 5 hours and 30% of its week
- **WHEN** the page shows the chat
- **THEN** the header's account button shows "gpt", two rings and "4% · 30%", without opening any menu
- **AND** its tooltip says "4% used" and "30% used"

#### Scenario: A phone in Persian, dark
- **GIVEN** the same chat on a 390 px screen in Persian and the dark theme
- **WHEN** the page shows it
- **THEN** the button shows the numbers in Persian digits and the page does not scroll sideways

#### Scenario: No numbers yet
- **GIVEN** a chat on a Codex account whose quota could not be read
- **WHEN** the page shows the chat
- **THEN** the button shows "– · –" and empty rings, never 0

### Requirement: CON-314 A limited chat opened again still goes on after an account switch
When a chat opens on a main session whose usage-limit pause is still kept (CON-227), the console SHALL open it as
limited, with that reset time. A switch to another account SHALL then go
on as for a chat that stayed open (CON-101): the session is told to continue.

#### Scenario: The main session was closed as idle while limited
- **GIVEN** the project's main session hit its account's limit and its chat was closed
- **WHEN** the owner opens it again and picks another account
- **THEN** the state says it is limited before the pick
- **AND** after the pick the session gets "Continue where you stopped" on the new account, once

#### Scenario: No limit kept
- **GIVEN** a session with no kept limit
- **WHEN** it opens again and the owner picks another account
- **THEN** it only switches; nothing is sent to it

### Requirement: CON-313 A Claude chat shows its Codex turns in its history
A Claude session that went on in Codex (CON-97) SHALL show, when it is opened again or reloaded, the owner's messages
and Codex's answers from its Codex thread's rollout together with the Claude part, turn by turn in time order. The
console's own text before the owner's words (memory, the other engine's context) SHALL never show.

#### Scenario: The owner reopens a main chat that moved to Codex
- **GIVEN** a Claude chat about three emails, then moved to Codex, where the owner asked "keep me after the emails"
- **WHEN** the owner opens the chat again
- **THEN** it shows the email talk, then "keep me after the emails" and Codex's answer
- **AND** not the Claude context the console put before the owner's words

### Requirement: CON-315 Summarize a Codex chat
An idle Codex chat SHALL offer Summarize and clear (CON-272). The confirmed action SHALL use the selected Codex
model and account, include the conversation across engines (CON-313), and keep the session id and thread links.
After success the chat SHALL reopen with the summary block (CON-274) and continue from that summary.
On failure the conversation and its context SHALL stay intact.

#### Scenario: Confirm in a Codex chat
- **GIVEN** a Codex session with messages
- **WHEN** the owner presses Summarize and clear or types `/compact` in the composer
- **THEN** the console asks for confirmation and cancelling leaves the chat alone
- **AND** confirming starts the same summary operation in either case

#### Scenario: A message waits for the Codex summary
- **GIVEN** a chat started on Codex
- **WHEN** the owner confirms the summary and sends another message while it runs
- **THEN** the message goes once after the summary in fresh Codex context under the same session id
- **AND** the reopened history starts with the three lists and includes the new turn

#### Scenario: A mixed chat and a pending model pick
- **GIVEN** a Claude session with Codex turns and a GPT model selected while a reply finishes
- **WHEN** the owner summarizes the idle chat
- **THEN** the selected Codex model receives both parts in order and the old messages disappear after success

#### Scenario: An incomplete summary
- **GIVEN** a Codex chat with messages
- **WHEN** the summary process fails or returns an empty or incomplete answer
- **THEN** the chat reports failure and its original history and Codex thread still work
- **AND** a `turn.failed` event frees the chat immediately even if Codex stays open (CON-280)

### Requirement: CON-317 A message sent while Claude works, or before its ack, never goes missing
The history SHALL show the owner's message that Claude read mid-turn (its `queued_command` row, with photos), and a
message the console took that the transcript does not have yet, once. It SHALL say which of the ids the page asks about
were taken. A message waiting for its ack when another chat opens SHALL be sent again with the same id when its chat
opens again, unless the console says it took it.

#### Scenario: Sent during an idle compact, back from a thread
- **GIVEN** the console compacts the main chat and the owner sends a message with a photo
- **WHEN** the owner opens a thread and comes back before Claude writes the message to its transcript
- **THEN** the chat shows the message once, and after Claude writes it, still once

#### Scenario: A message sent while Claude answers
- **GIVEN** a message Claude read in the middle of a turn
- **WHEN** the chat is opened again
- **THEN** it shows the message and its photo

#### Scenario: No ack before the thread opened
- **GIVEN** a message sent on a slow line with no ack yet
- **WHEN** the owner opens a thread and comes back
- **THEN** the page sends it again with the same id, and its ack frees the box
- **AND** when the console already took it, nothing is sent again and the box is freed

### Requirement: CON-318 The account menu refreshes every account's usage
The account menu (the header's and a chat's) SHALL have a round Refresh icon button beside Close. One press SHALL read
every Claude and Codex account again, never from the cache, with the button busy (`aria-busy`, the moving skeleton) until
the answer. Then the menu SHALL show the new numbers and one toast the result: `ok`, `error` with a plain reason when the
network is down, or `info` with the names of the accounts that were not read (CON-494).

#### Scenario: A refresh reads every account again
- **GIVEN** the account menu open, with Claude and Codex accounts
- **WHEN** the owner presses Refresh
- **THEN** the button is busy until the console answers, the menu shows the new numbers and an `ok` toast says they are updated

#### Scenario: No network
- **GIVEN** no account can be reached
- **WHEN** the owner presses Refresh
- **THEN** an `error` toast says the network is not reachable and the button is ready again

### Requirement: CON-319 Each account shows when its numbers were read
Each account's numbers in the account menu SHALL show the time they were read ("Updated 14:32", page digits). A Claude read
that fails SHALL keep the last good numbers of the account, marked stale with their time and the reason; with none, the
reason alone shows.

#### Scenario: A failed read keeps the last numbers
- **GIVEN** a Claude account read once with numbers
- **WHEN** a later read fails
- **THEN** the console gives the same numbers with `stale`, their time `at` and the reason `why`

### Requirement: CON-320 A refresh reads all accounts at once, each with a short limit
`POST /api/usage/refresh` SHALL read every Claude and Codex account at once and answer `{claude, codex}` in the shapes of
`/api/usage` and `/api/codex-usage`. A Claude read, the PC login's own refresh included, SHALL end after `usage_timeout`
seconds (10 by default). One slow or broken account SHALL never hold back or fail the others.

#### Scenario: A slow account does not hold the others
- **GIVEN** one Claude account whose API never answers and another one that answers
- **WHEN** the page asks for a refresh
- **THEN** the answer comes within about `usage_timeout` seconds, with the second account's numbers and the first one's reason

### Requirement: CON-321 One default account for both engines
The console SHALL have one default account at a time, shared by Claude and Codex: the default account of the default
engine (`main_engine`, CON-142). Making any account the default SHALL also set the default engine to its engine, and
GET /api/state SHALL return `default_engine`. A new chat with no project SHALL start on it, with that engine's default
model. A chat's or thread's own pick SHALL NOT change it (CON-32). With no saved engine, Claude's is the default.

#### Scenario: A Codex pick replaces the Claude default
- **GIVEN** the default Claude account `work` and the Codex account `gm`
- **WHEN** the owner makes `gm` the default
- **THEN** GET /api/state has `default_engine` `codex` and `default_codex_account` `gm`, and AI accounts shows one card as the default, `gm`

#### Scenario: Back to Claude
- **GIVEN** the default Codex account `gm`
- **WHEN** the owner makes the Claude account `work` the default
- **THEN** `default_engine` is `claude`, and only `work` carries the Default pill

#### Scenario: Old settings
- **GIVEN** a console that saved both a default Claude and a default Codex account, and no default engine
- **WHEN** it starts with this version
- **THEN** the Claude account is the one default, and both accounts are still listed

#### Scenario: A chat's pick
- **GIVEN** the default `work` (Claude)
- **WHEN** a project's chat switches to the Codex account `gm`
- **THEN** the default is still `work` and `default_engine` is still `claude`

### Requirement: CON-323 The main session's thread rules are built in
The main session's built-in system prompt (Claude and Codex) SHALL hold the thread rules: only a thread still at work
takes a new task, an ended one never; `continue` only for a stopped or failed task or one a limit paused; `cancel` clears a
failed or stopped task; never wait for a limit or a thread with a session timer; a waiting thread is not done and goes on by itself; `[[console:remember]]` is never for the
console's rules. The rules SHALL be general and part of the console.

#### Scenario: A new console with no memory
- **GIVEN** a main session with threads on and an empty console memory
- **WHEN** the console starts it
- **THEN** its system prompt holds: only a thread at work takes a new task; an ended thread never does and the task gets
  a new title; continue only for a stopped or failed task or one a limit paused; cancel clears a failed task; stopped threads that never start
  are cancelled and closed; `[[console:remember]]` is not for the console's rules

#### Scenario: No session timers
- **WHEN** the console starts a main session with Claude or Codex
- **THEN** its rules say never to wait with a timer or reminder of its session (CronCreate, ScheduleWakeup): a chat nobody
  watches closes after 30 minutes and they are lost, and the console goes on by itself

### Requirement: CON-324 An ended thread takes no new task
A task (`[[console:thread]]`) whose title names a thread of the main session with no running or queued task SHALL go
to a new thread titled with the next free `Title (N)` (N from 2), and the main session SHALL be told the new title. Tasks
of one answer with that title share the new thread. A thread with a running or queued task (also with a question, a
permission or a limit) takes it as before. `continue` SHALL queue a paused task; on any other running task it
SHALL do nothing and say why.

#### Scenario: A task for a closed thread
- **GIVEN** the thread `C` was closed
- **WHEN** the main session hands a task titled `C`
- **THEN** a new thread `C (2)` with its own session gets it, `C` keeps its history untouched, and the main session is told
  the task went to `C (2)`

#### Scenario: A task for a thread at work
- **GIVEN** the thread `C (2)` runs a task
- **WHEN** the main session hands another task titled `C (2)`
- **THEN** it is queued on `C (2)` and no new thread is made

#### Scenario: Continue on a working thread
- **WHEN** the main session sends `continue` for a thread that runs a task
- **THEN** nothing changes and it is told continue is only for a stopped or failed task

#### Scenario: Continue on a paused thread
- **GIVEN** a thread a limit paused in a project with automatic resume off
- **WHEN** the main session sends `continue` after the reset
- **THEN** it goes on once in the same session

### Requirement: CON-325 A thread follows its main chat's account only on the same engine
A new thread SHALL prefer its main chat's account of the thread's engine only when the main chat runs the same
engine (Claude under Claude, Codex under Codex). Under a main chat of the other engine it SHALL prefer its own engine's
default account and SHALL keep it when the main chat switches. A thread picked by hand SHALL keep its account. One account
MAY serve many threads.

#### Scenario: Same engine
- **GIVEN** a main chat on Claude with the account `work`, and `thread_engine` `claude`
- **WHEN** it hands a new task
- **THEN** the thread opens on `work`

#### Scenario: Other engine
- **GIVEN** a main chat on Codex with the Codex account `gm`, the default Claude account `pc`, and `thread_engine` `claude`
- **WHEN** it hands a new task
- **THEN** the thread opens on the Claude account `pc`, not on any account taken from `gm`

#### Scenario: Codex under Codex
- **GIVEN** a main chat on Codex with the Codex account `gm2`, and `thread_engine` `codex`
- **WHEN** it hands a new task
- **THEN** the thread runs Codex on `gm2`

### Requirement: CON-326 A switch of the main chat moves its stopped threads
When the main chat's account of its own engine changes, each same-engine thread not picked by hand SHALL move to the
new account and be queued once to continue, when a usage limit paused its task or a limit, a closed chat or a restart
stopped it. A task the owner or the main session stopped or cancelled, and a thread of the other engine, SHALL NOT change.
A Claude account whose usage reads full SHALL keep them as they are. Each moved thread SHALL write one audit event.

#### Scenario: A paused Claude thread
- **GIVEN** a Claude main chat on `rs1` and its Claude thread paused because `rs1` is full
- **WHEN** the owner switches the main chat to `rs2`
- **THEN** the thread goes on once, on `rs2`, with no wait for the resume scheduler

#### Scenario: A stopped thread
- **GIVEN** a thread whose task stopped when the console restarted
- **WHEN** the owner switches the main chat to `rs2`
- **THEN** the thread goes on once, on `rs2`

#### Scenario: Stopped by the owner
- **GIVEN** a thread the owner stopped from the threads list
- **WHEN** the owner switches the main chat to `rs2`
- **THEN** the thread is not sent anything and keeps its account

#### Scenario: A thread of the other engine
- **GIVEN** a Codex main chat and a Claude thread paused by its limit
- **WHEN** the owner switches the main chat's Codex account
- **THEN** the Claude thread does not change

### Requirement: CON-327 The main session hears of a thread's limit, and the card switches it
When a thread's turn ends on a usage limit, the console SHALL at once tell its main session one line with the thread,
the account, the reset time and what really happens next, never the limit text, once per pause. The card of a limited,
stopped or failed thread SHALL have "Switch account and continue": a dialog of its engine's accounts; the pick SHALL move
only this thread, kept as its own pick, and queue its task to continue.

#### Scenario: The main session is told
- **GIVEN** a working thread "Wall" on the account `rs1`
- **WHEN** `rs1` hits its limit, resetting at 14:30
- **THEN** the main session gets one line that "Wall" hit the limit of `rs1`, with 14:30, and no limit text
- **AND** a resumed turn that hits the limit again sends no second line

#### Scenario: Switch account and continue
- **GIVEN** the thread "Wall" limited on `rs1`
- **WHEN** the owner presses "Switch account and continue" on its card and picks `rs2`
- **THEN** the thread goes on on `rs2`, the main chat stays on `rs1`, the default account does not change, and a toast says it

#### Scenario: What happens next
- **WHEN** the project's automatic resume is off and a thread hits its limit
- **THEN** the line says automatic resume is off and asks for `continue` after the reset or another account
- **AND** with it on and a known reset, the line says the thread goes on by itself after the reset
- **AND** with it on and no known reset, the line says it goes on when the account shows room
- **AND** when nothing is paused (CON-446), the line says nothing of it goes on by itself

### Requirement: CON-322 The terminal's last row is always seen
The console SHALL size the Terminal from its screen's content box (its size minus its own padding): the rows and columns
it gives the shell SHALL all fit fully inside it, so no row or column is cut. Under the last row an empty band of about
one row (at least 12 px) SHALL stay above the key bar, or above the status line where there is no key bar. The size SHALL
be measured again when the screen changes size and when the font has loaded.

#### Scenario: A phone
- **GIVEN** the Terminal on an iPhone, with the key bar under it
- **WHEN** the shell fills every row
- **THEN** the last row ends at least 12 px above the key bar's top, and every row and column is inside the screen

#### Scenario: A computer
- **GIVEN** the Terminal on a computer (no key bar)
- **WHEN** the window is made shorter
- **THEN** the terminal has fewer rows, and the last one still ends at least 12 px above the status line

### Requirement: CON-328 A thread cleans up after itself
The first message of a new thread SHALL tell it to remove the git worktrees and temporary branches it made once its task
ends (done, failed or dropped). The main session's built-in system prompt (Claude and Codex) SHALL say the same. The rule
SHALL be general and part of the console.

#### Scenario: A new thread
- **GIVEN** a console with threads on and an empty console memory
- **WHEN** the main session hands a task to a new thread
- **THEN** the thread's first message tells it to remove its worktrees and temporary branches when the task ends, and
  the main session's system prompt says the same

### Requirement: CON-329 Each pane of the split has its own usage pill
While a thread shows beside its main session on a computer (CON-153), the app header SHALL NOT show the usage pill. The
main chat's header SHALL show its own before the project's gear, and the thread's header its own at its end. Each SHALL be
the existing pill of its own session's engine and account, and a tap SHALL open that session's account menu (CON-75). One
pane and a phone SHALL keep the pill in the app header.

#### Scenario: A Codex main chat and a Claude thread
- **GIVEN** a main chat on the Codex account `gm` and its thread on the Claude account `work`, side by side
- **WHEN** the owner looks at both headers
- **THEN** the main chat's pill shows `gm` and what is left, the thread's pill shows `work`'s rings and numbers
- **AND** the app header has no usage pill

#### Scenario: Two accounts of one engine
- **GIVEN** a main chat on the Claude account `work` and its thread on the Claude account `side`
- **WHEN** the owner taps the thread's pill and picks `work` there
- **THEN** only the thread switches, and its pill shows `work` once the console confirms it
- **AND** the main chat's pill and account stay as they were

#### Scenario: One pane again
- **GIVEN** the split with both pills
- **WHEN** the owner closes the thread, or the window gets narrow
- **THEN** the pill is back in the app header, of the chat on the page

### Requirement: CON-330 A limited account shows on its pill
When a chat's account hit its usage limit (CON-98), its pill SHALL show it with a `--bad` border and a clock before the
rings, and SHALL put the limit words with the reset time first in its tooltip and accessible name. While the pill is in the
chat's header (CON-329) the title SHALL NOT repeat the limit, and a thread badge that only says the limit SHALL NOT show.

#### Scenario: A limited thread beside its main session
- **GIVEN** a thread whose account hit its limit, resetting at 14:30, beside its main session
- **WHEN** the owner looks at the thread's header
- **THEN** its pill has the red border and clock, and its name says "Usage limit reached · resets 14:30"
- **AND** the header has no "Usage limit reached" text, and the main chat's pill is not limited

### Requirement: CON-331 The pills follow at once
A pill SHALL redraw at once when its pane opens another thread or its session's account changes. A refresh of the usage in
one pane SHALL give the other pane the same numbers at once, only between pages of the same console.

#### Scenario: Refresh in the thread
- **GIVEN** the split with both pills
- **WHEN** the owner presses Refresh in the thread's account menu
- **THEN** the main chat's pill shows the same fresh numbers without a reload

### Requirement: CON-332 Usage shows what is used on every engine
Every usage number of the console (pills, account menus, cards, phone) SHALL show the percent used, as Claude does, for
the 5 hours and the week. A Codex window SHALL show the console's own `used` (Codex's `usedPercent`) as it is, never turned
into "left" and back; the number, bar, colour, tooltip and accessible value SHALL say "used". A window with no data, or an
account with no limits, SHALL never show 100% or 0%.

#### Scenario: Left becomes used
- **GIVEN** a Codex account whose page showed "89% left" for 5 hours and "55% left" for the week (11 and 45 used)
- **WHEN** the owner opens its account menu or looks at its pill
- **THEN** they show "11% used" and "45% used", bars of 11% and 45%, green

#### Scenario: The ends
- **GIVEN** Codex windows with 0 and 100 percent used
- **WHEN** the owner opens the menu
- **THEN** they show "0% used" (an empty bar) and "100% used" (a full red bar)
- **AND** a Claude window with 100% used still shows 100%, a full red bar

#### Scenario: No data
- **GIVEN** a Codex account that only reports its week, and one with no limits
- **WHEN** the owner opens the menu
- **THEN** the missing 5 hours says it is unavailable and the other account says why, with no percent

### Requirement: CON-333 A thread reports an interruption
The console SHALL tell the parent once in a short `[Console thread]` message when a worker stops or fails, including a lost process after restart. The message SHALL give its title, state, reason and current queue. A control result counts as the report. Recovery SHALL keep existing limit pauses.

#### Scenario: Interrupted by restart
- **WHEN** the console starts with a previously running worker
- **THEN** the parent hears it stopped because the console restarted, and the task stays stopped

#### Scenario: No successful reply
- **WHEN** the worker fails without answering
- **THEN** the parent hears the failure and its cause without engine diagnostics

### Requirement: CON-334 The parent sees the actual turn
The parent queue and public task states SHALL show running only for a busy worker with a live engine process. They SHALL distinguish launch, permission, question, inactivity and usage limits. Both parent engines SHALL be instructed to claim running only on current evidence, report stops and limits immediately and suggest continuing after reset or switching the worker's account.

#### Scenario: Waiting for the owner
- **WHEN** the worker needs permission or asks a question
- **THEN** the parent hears which input is needed and the queue shows the wait

#### Scenario: Evidence for the owner
- **WHEN** a main session on Claude or Codex receives its instructions
- **THEN** they require current evidence and prompt notice of a stop or limit with recovery options

### Requirement: CON-335 A quiet turn is visible
After a configurable interval without output from a working engine, the console SHALL tell the parent once per quiet spell and show the inactivity on the card. Output SHALL clear the warning. Silence alone SHALL NOT stop the process or free a slot.

#### Scenario: A long command
- **WHEN** a live worker produces no output past the configured interval over several scheduler passes
- **THEN** the parent hears once about the silence, and the worker can finish normally

### Requirement: CON-336 A limited pill shows its reset hour
When a usage pill is limited (CON-330) and the reset time is known, the pill SHALL show the reset hour beside its clock,
in page digits, with the weekday when the reset is more than 20 hours away. With no known reset the pill SHALL show the
clock alone. The tooltip and accessible name SHALL stay as in CON-330.

#### Scenario: Reset at 14:30
- **GIVEN** a chat whose account hit its limit, resetting at 14:30
- **WHEN** the owner looks at its usage pill
- **THEN** the pill shows the red clock and "14:30" beside it

#### Scenario: Reset not known
- **GIVEN** a chat whose account hit its limit with no reset time
- **WHEN** the owner looks at its usage pill
- **THEN** the pill shows the red clock alone

### Requirement: CON-338 Network for online engines
Settings SHALL offer Off, System proxy, V2Ray and SSH. Only Claude Code, Codex and account usage reads SHALL take the selected loopback proxy. The configuration and console SSH key SHALL stay in the sealed store. No API read, log or error SHALL expose them or the password.

#### Scenario: Change the connection
- **WHEN** the owner enables a proxy
- **THEN** new online processes and quota reads use it while the terminal, local models, system settings and Dalan connections stay unchanged

#### Scenario: Import a profile
- **WHEN** the owner pastes a vless, vmess, trojan or ss link or JSON, or scans a QR with the browser
- **THEN** only a supported outbound can run with a console-controlled listener on 127.0.0.1
- **AND** invalid input leaves the existing connection intact

### Requirement: CON-339 Explicit sing-box installation
The console SHALL check for sing-box locally and offer an install or update only by user action. It SHALL use the latest official stable GitHub release for the OS and CPU, verify its SHA-256, extract only the binary in the console folder without elevation and check its version by running it.

#### Scenario: Missing or broken download
- **WHEN** a dependency is missing or a download fails verification
- **THEN** opening Network downloads nothing and an unsuccessful installation keeps the previous program intact

### Requirement: CON-340 Confirmed SSH setup
The console SHALL pin the server host key and use a password from a dialog only once in memory. It SHALL inspect Debian or Ubuntu with systemd before showing the planned changes and require confirmation before making any.

#### Scenario: Cancel or unsupported host
- **WHEN** login fails, the host is unsupported or the user cancels
- **THEN** the server receives no changes

#### Scenario: Set up a server
- **WHEN** the user confirms the inspected server and plan
- **THEN** the console installs sing-box with VLESS and Reality, connects with the resulting profile and uses its own key for later SSH access

### Requirement: CON-341 Connection checks and recovery
The console SHALL check the active route roughly every ten seconds and show green, orange or red status in Settings and the header.

#### Scenario: Lost connection
- **WHEN** checks fail repeatedly
- **THEN** automatic resets back off until success and the owner can cancel or start again at once (CON-444)

### Requirement: CON-342 The header's logo and words share one centre line
The app header's C logo, its name, its version and the usage pill SHALL share one centre line, within 1 px, for any top
padding of the header: in a browser tab and in the installed app, in both languages, on a phone and a computer.

#### Scenario: The installed app on a computer
- **GIVEN** the console installed as an app on a 1280 px screen, so the header has its larger top padding
- **WHEN** the owner opens it
- **THEN** the centre of the logo above the dock is within 1 px of the centre of the name and of the usage pill

### Requirement: CON-345 Several network connections
Settings › Network SHALL keep a list of connections (name, type V2Ray, SSH or System proxy, state) with New, Edit, Delete and one start and stop button (CON-444). At most one SHALL be the active route of Claude Code, Codex and usage reads, none means Off. Only a positive `network_profiles` SHALL limit the list. Zero (default) means unlimited. Hosts in `network_direct` (default `dalanet.ir,dalans.ir`) SHALL never use the route.

#### Scenario: Add and switch
- **WHEN** the owner adds a second connection and it passes its check
- **THEN** it becomes the active route and the first one stays in the list, ready to start again

#### Scenario: Delete the active connection
- **WHEN** the owner deletes the active connection and confirms
- **THEN** the route turns Off and no other connection is changed

#### Scenario: Limit
- **WHEN** a positive limit is configured and the list already holds `network_profiles` connections
- **THEN** a new one is refused with a clear reason and nothing changes

#### Scenario: Earlier connection
- **WHEN** the console starts with the single connection of m327
- **THEN** it shows as one connection in the list, active when it was in use

### Requirement: CON-346 SSH keys before a password
SSH setup SHALL first try the keys this computer already has for the server (ssh-agent, `~/.ssh`, `~/.ssh/config`) without any prompt, against the pinned host key. It SHALL ask for the password only when no key is accepted, and then use it once in memory.

#### Scenario: A key is accepted
- **WHEN** the owner's key opens the server
- **THEN** the plan of changes shows with no password asked

#### Scenario: No key is accepted
- **WHEN** no key opens the server
- **THEN** the page asks for the password and says the key was not accepted

### Requirement: CON-347 Checked login before any change
Before it changes the server or the active route, the console SHALL log in once to check the server and fail with one clear reason: wrong password, key not accepted, server unreachable, host key changed, or what the server lacks (Debian or Ubuntu, systemd, python3, root or passwordless sudo, an earlier install). OpenSSH's own output SHALL never be shown, logged or saved. A wrong password or key SHALL allow another try without a new scan.

#### Scenario: Wrong password
- **WHEN** the password is wrong
- **THEN** the page says the password is wrong, may try again, and the server and the active route are unchanged

#### Scenario: Server cannot run it
- **WHEN** the server lacks passwordless sudo or another requirement
- **THEN** the page names it before the plan, and nothing is installed

### Requirement: CON-348 A usage limit holds only its own model
A usage limit SHALL belong to the model (and so its engine) and the account that hit it. Only a chat on that model SHALL
show it as limited and hold the owner's messages (CON-277). On another model the chat SHALL send at once and keep the
limit; back on the limited model before its reset, messages SHALL wait again. Moving the chat to another account SHALL
clear the limit, as before.

#### Scenario: Back on the limited model
- **GIVEN** a chat on Opus whose account hit its limit until 14:30
- **WHEN** the owner moves it to Sonnet, sends a message, then moves it back to Opus and sends another before 14:30
- **THEN** the first message goes at once and the second waits for 14:30

### Requirement: CON-349 Another model sends the held messages at once
When the owner picks a model that is not limited while messages are held for a limit, the held messages SHALL go at once,
in order, on the new model.

#### Scenario: Switch to another model
- **GIVEN** a chat whose model hit its limit until 14:30 and one held message
- **WHEN** the owner picks another model
- **THEN** the held message goes now, on that model, and the chat is no longer shown as limited

### Requirement: CON-350 A Codex thread goes on after its reset
The automatic resume (CON-225 to CON-228) SHALL read a Codex account's quota for a thread or main session paused on a
Codex account, as it reads a Claude account's usage, so a paused Codex thread or main session goes on by itself once its
account has room.

#### Scenario: Codex quota resets
- **GIVEN** a Codex thread paused by its account's quota until 14:30
- **WHEN** 14:30 comes and the account's quota has room
- **THEN** the thread goes on in its own session, once

### Requirement: CON-351 Free models never wait for a limit
Setting `free_models` SHALL list the models that never wait for a usage limit: an exact name, or a pattern where `*`
matches any text. Its default SHALL be `["*instant*"]` (the GPT Instant family). A chat on a free model SHALL never be
shown as limited and SHALL send every message at once. The models list SHALL show the setting.

#### Scenario: A free model at the limit
- **GIVEN** `free_models` lists a model and a chat on it hit a limit
- **WHEN** the owner sends a message
- **THEN** it goes at once, never held

### Requirement: CON-352 A reasoning gauge beside the model
The composer SHALL show a round gauge beside the model. It SHALL open a labeled, stepped slider for Low, Medium, High,
Extra high and Max: the levels the model lists (CON-555), or for a model with no list all five for Claude and the first four for Codex.
The gauge SHALL show the chosen level, or the model's own level where none is set. A fixed model such as Instant SHALL have no slider.
The control SHALL work with keyboard and touch in either direction.

#### Scenario: Choose a level and reset it
- **WHEN** the owner opens the gauge in a Claude chat, picks Max and then Medium
- **THEN** the gauge moves to Max and back, and Escape returns focus to the gauge

#### Scenario: A GPT model
- **WHEN** the owner switches to Codex on a model with no list of its own
- **THEN** the scale ends at Extra high, and picking Instant hides the gauge

### Requirement: CON-353 The next turn keeps the chat's own effort
A new chat SHALL start on medium effort (CON-419). The console SHALL keep each chat's choice with its model, even when
picked during a turn. It SHALL pass explicit levels as Claude's `--effort` or Codex's `model_reasoning_effort`. It SHALL
omit the override for single-level models and for a chat with no level.

#### Scenario: Close while busy
- **WHEN** the owner selects Extra high while Claude works and reopens the chat
- **THEN** it starts with `--effort xhigh` even if a new chat starts on medium

#### Scenario: Codex default and override
- **WHEN** the owner starts a Codex chat, chooses High and then switches to Instant
- **THEN** the first turn gets `model_reasoning_effort=medium`, the next one `high`, and Instant none

### Requirement: CON-354 Threads inherit effort once
A new thread SHALL take the router's effort at creation unless its hand names one (CON-375). A thread SHALL keep
later changes independently of the main chat.

#### Scenario: A thread chooses its own effort
- **WHEN** a main chat on High creates a medium task and the owner changes the thread to Low
- **THEN** the thread starts on Medium, reopens on Low and the main chat stays on High

### Requirement: CON-358 V2Ray links in their common forms
The link reader SHALL accept VLESS, VMess, Trojan and Shadowsocks links with Reality or TLS and the tcp, ws, grpc,
http, httpupgrade, quic or xhttp transport. It SHALL ignore parameters it does not use, allow an empty host or flow,
a punycode domain and any port from 1 to 65535. A transport that the connection's program cannot run SHALL get one short
sentence that names it, never only "not valid" and never with the program's own words.
The link SHALL never be logged or shown in an error.

#### Scenario: A Reality XHTTP link with extra parameters
- **WHEN** the owner adds `vless://<uuid>@xn--<domain>:2?encryption=none&security=reality&type=xhttp&mode=auto&path=/&host=&fp=chrome&pbk=…&sid=…&sni=…&spx=…&extra=…&x_padding_bytes=100-1000&support-x25519mlkem768=true#<emoji>`
- **THEN** the console builds a VLESS outbound with Reality and an `xhttp` transport that keeps `extra` and `spx` (CON-432), ignoring the other parameters

#### Scenario: sing-box has no XHTTP
- **WHEN** a link uses XHTTP, which the installed sing-box does not have
- **THEN** Xray runs it (CON-431); for another transport that sing-box refuses, the page says in one sentence that this link's transport does not work, the old route stays, and sing-box's own words are only in the network log

### Requirement: CON-359 A lost route reconnects by itself
When the active route is lost (its checks fail `network_failures` times, or sing-box exits), the console SHALL start
it again by itself after the waits in `network_retry` (2, 5, 10, 30, then 60 seconds each time) until a check passes or the
owner stops it. Checks SHALL go on between two starts, every `network_interval`.
A check that began before the wait was over SHALL never cause the next start.
The page SHALL show "Retrying (attempt N)" in the status pill and the header's signal.

#### Scenario: A miss
- **WHEN** one check fails
- **THEN** the next check runs after the first wait (2 seconds), not after the full interval

#### Scenario: Reset
- **WHEN** the owner cancels the retries and presses play
- **THEN** the route starts again at once and the attempts count from the start

#### Scenario: The server comes back
- **WHEN** the route drops and the server answers again after 20 seconds
- **THEN** the console tried after 2, 5 and 10 seconds, the page showed attempts 1 to 3, and it turns green without a press

#### Scenario: Hours later
- **WHEN** the server answers again after many failed tries
- **THEN** the route turns green without a press, and one tunnel program runs

#### Scenario: A slow check right after a start
- **WHEN** a check begins as the tunnel program starts, fails, and ends after the next try is due
- **THEN** the program is checked again before it is started again

#### Scenario: Stop
- **WHEN** the owner presses the button (CON-444) while it is retrying
- **THEN** no more tries run and the state is Off

### Requirement: CON-355 The network page follows the settings design
Settings › Network SHALL be sections of boxes like Devices, with no card around them and no status section: the connections box (a head row with Test ping and New and no count, then one row per connection, then the scope note), the program row and the log. Every row and note SHALL have the box's own padding, and dividers SHALL run edge to edge only between rows. Spacing SHALL use the console's tokens.

#### Scenario: Phone
- **WHEN** the page opens at 320 px
- **THEN** no text touches a box edge, the rows keep one padding and nothing scrolls sideways

#### Scenario: No connections
- **WHEN** the list is empty
- **THEN** one padded line says so inside the connections box

### Requirement: CON-356 New connection opens inside the page
New and Edit SHALL show their form inside the connections box, never in a modal. The SSH questions (server key, password, plan) SHALL also stand inside the page. While one is open, New SHALL be off.

#### Scenario: New connection
- **WHEN** the owner presses New
- **THEN** the form opens in the page and no dialog opens

#### Scenario: Cancel
- **WHEN** the owner cancels an SSH question
- **THEN** the form closes, the server is not changed and no password is kept

### Requirement: CON-357 Live install steps
An SSH setup SHALL show its steps in the page: connect to the server, sign in, download, install, start the service and test the connection. The local sing-box button SHALL show download and install with outcomes in the log. Each step SHALL be waiting, running, done or failed, and a failed step SHALL give its reason in words. A password SHALL never be shown, sent back or saved in a step.

#### Scenario: Install runs
- **WHEN** the owner approves the plan
- **THEN** the steps move from waiting to running to done as the server reports them

#### Scenario: A step fails
- **WHEN** an SSH step fails
- **THEN** it shows as failed with its reason, the steps after it stay waiting and Close leaves the list

### Requirement: CON-360 A thread's own account switch continues its task
When the owner switches a thread's Claude or Codex account in the thread's own chat, the console SHALL act as "Switch
account and continue" (CON-327): a task a usage limit paused, or that stopped by itself, SHALL go on once in the same
session, and the switch itself SHALL send nothing. The picked account SHALL win over an account the task was tied to, also
when the task already waits in the queue. An owner's or main session's stop, a question and a permission wait
SHALL stay as they are.

#### Scenario: A limited Claude thread
- **GIVEN** the thread "Wall" limited on `rs1`
- **WHEN** the owner opens its chat and picks the account `rs2` there
- **THEN** "Wall" goes on once on `rs2` in the same session, the "account was switched" message is not sent, the main chat stays on `rs1` and gets one line

#### Scenario: A limited Codex thread
- **GIVEN** a Codex thread the main session gave to `quota8`, limited by the quota of `quota8`
- **WHEN** the owner picks the Codex account `quota9` in its chat
- **THEN** it goes on once on `quota9`

#### Scenario: Automatic resume was first
- **GIVEN** such a thread, already back in the queue by automatic resume, with no free place
- **WHEN** the owner picks `quota9` in its chat and a place gets free
- **THEN** it goes on on `quota9`, never on `quota8`

#### Scenario: The owner's stop is kept
- **GIVEN** a thread the owner stopped
- **WHEN** the owner picks another account in its chat
- **THEN** the thread stays stopped and nothing is sent

### Requirement: CON-361 A QR scan that works on every browser
Settings › Network SHALL read a V2Ray QR code from the camera in the page, with the browser's QR detector or else a
decoder kept in the console (no other host). It SHALL offer no photo or gallery picker: the camera, or the link by hand.
A failure SHALL say its reason and to paste the link. The read text SHALL go into the field, and the camera SHALL stop
when the scan ends.

#### Scenario: iPhone with no QR detector
- **GIVEN** a browser with no `BarcodeDetector`, as Safari and the iPhone app
- **WHEN** the owner scans the QR with the camera
- **THEN** the link is in the field and recognized

#### Scenario: Camera not allowed
- **WHEN** the camera cannot be used (not https, no camera, or in use by another app)
- **THEN** the page names that reason and says to paste the link or JSON; no photo is asked for

#### Scenario: Camera refused
- **WHEN** the owner did not allow the camera
- **THEN** the page says the camera was denied, how to allow it, and to paste the link instead

#### Scenario: No QR in the photo
- **WHEN** the camera sees no QR code
- **THEN** the scan goes on until a QR is read or the owner presses Cancel, and nothing is put in the field

#### Scenario: No photo picker
- **WHEN** the owner opens New connection with the V2Ray type
- **THEN** the form has Scan QR with camera and the link field, and no photo button

### Requirement: CON-362 A clear link field
The V2Ray "Link or JSON" field SHALL show made-up samples of each kind and a help line on what to paste. While the
owner types, it SHALL say the text's kind or why it is not recognized, showing only the kind and the reason. Continue SHALL
keep the form and say what is missing; the console still checks the link in full (CON-338).

#### Scenario: Samples
- **WHEN** the owner opens New connection
- **THEN** the field shows vless, vmess, trojan, ss and JSON `outbounds` samples with no real address, id or key

#### Scenario: A pasted link
- **WHEN** the owner pastes a complete vless link
- **THEN** the field says "VLESS link recognized"

#### Scenario: Something else
- **WHEN** the owner pastes a hysteria2 link and presses Continue
- **THEN** the field says hysteria2 is not supported and which links are, the form stays and nothing is sent

#### Scenario: Reasons
- **WHEN** the text is an incomplete link, more than one line, invalid JSON or JSON with no supported outbound
- **THEN** the field names that reason

### Requirement: CON-363 A network log
The console SHALL write every network step with its time to `network.log` in the console folder. A line SHALL never
hold a link, UUID, key, password or full host: only the kind, a masked host and the port. The file SHALL turn over at
`network_log_kb`, keeping `network_log_files` files. Settings › Network SHALL show its last `network_log_lines` lines
with Reload and Copy.

#### Scenario: A crash is in the log
- **WHEN** sing-box ends by itself
- **THEN** the log has its start (kind, masked host, port), its last words with the server and password masked, and its exit code, each with the time

#### Scenario: The file turns over
- **WHEN** the log reaches `network_log_kb`
- **THEN** it moves to `network.log.1` and the oldest file goes, at most `network_log_files` files

### Requirement: CON-364 The network never locks the console
No network request SHALL wait for another network action for more than a few seconds. Installs and SSH setups SHALL
hold no lock and a status read SHALL take none, so start, stop and New work during an install or a retry. Stopping
sing-box and the console's own exit SHALL never wait on each other. The page SHALL give up on an answer after 20
seconds and say so.

#### Scenario: No answer
- **WHEN** a status read gets no answer
- **THEN** the page says "Console not answering", not Offline, and asks again

#### Scenario: Add while a route runs
- **WHEN** the owner adds a connection while another one runs
- **THEN** the old sing-box stops, the new one starts, and every following request answers at once

#### Scenario: Stop during a server install
- **WHEN** the owner presses Stop while an SSH setup installs
- **THEN** the route is Off at once and the install goes on; a second setup is refused with "an install is running"

### Requirement: CON-365 An error says its cause
When sing-box or Xray refuses a config, the toast SHALL be one short sentence that names the program and points to Log.
The program's own words SHALL be only in the network log, up to 2000 characters, with the server, id, keys and path
masked. A failed server install step SHALL name its step and error. VMess or VLESS over TCP with V2Ray's fake HTTP header
SHALL be refused by name. No error SHALL blame the sing-box installation when the cause is elsewhere.

#### Scenario: A refused config
- **WHEN** the program's check refuses a new connection
- **THEN** the toast says in one sentence that the program did not accept it and that the reason is in Log, the answer to the page holds none of the program's words, and the old route stays

### Requirement: CON-366 A route that keeps crashing is tried again
When sing-box ends by itself, or cannot start, the console SHALL try it again as in CON-359, with no last try. Until a
check passes the status SHALL hold the exit code and sing-box's cleaned last line as its reason.

#### Scenario: A link sing-box cannot hold
- **WHEN** sing-box ends at each start
- **THEN** the status is Retrying with the exit code and the last line, and each next start waits as `network_retry` says

#### Scenario: It holds again
- **WHEN** a later start stays up and its check passes
- **THEN** the route is Connected without a press

### Requirement: CON-367 A visible SSH setup
Before approval the SSH plan SHALL say what is installed (a VLESS Reality server with sing-box), where (its folder,
service and port), how long it takes and that nothing else changes. While it runs, the page SHALL show each step's
state and the install's last output lines. A failed step SHALL show its reason and the error's name.

#### Scenario: GitHub refuses the download
- **WHEN** the server gets HTTP 403 for the sing-box release
- **THEN** the download step is failed with "The server could not download or verify sing-box from GitHub (HTTPError 403)"

### Requirement: CON-368 Each connection shows its kind
Settings › Network SHALL show an icon by each connection’s name and below it a small label of its kind: VLESS, VMess,
Trojan, Shadowsocks, JSON (an imported JSON config), SSH or System proxy. The console SHALL send only the kind, never
the server, the link or a key. An icon SHALL be drawn in the page (rule 7) and the label SHALL say the kind in words.

#### Scenario: A freely named connection
- **WHEN** the owner names a VLESS link "Office"
- **THEN** its row shows the VLESS icon and the label "VLESS" below "Office"

### Requirement: CON-369 A ping per connection
**Ping** SHALL test every connection, and a row's button that one: a TCP connection straight to the server's host and
port (the system proxy's for System proxy), never through the route, in the background with no network lock, at most
`network_ping_parallel` at a time, each within `network_ping_timeout` seconds. The row SHALL show "120 ms" with a
colour and a word (good, fair, slow by `network_ping_good` and `network_ping_slow`) or a short reason.

#### Scenario: Nothing private
- **WHEN** a ping ends
- **THEN** its answer and its `network.log` line hold the kind, a masked host, the port and the result, never a link, UUID, key or password

#### Scenario: Ping all
- **WHEN** the owner presses Ping
- **THEN** the request answers at once, each row shows "testing", then its time or its reason

#### Scenario: A server that does not answer
- **WHEN** a server does not answer within `network_ping_timeout`
- **THEN** its row says "No answer" and the other rows keep their own results

#### Scenario: A system VPN answers
- **GIVEN** a system VPN that accepts every connection by itself, also one to a reserved address that nobody has (192.0.2.1)
- **WHEN** the owner presses Ping
- **THEN** the row says that the system VPN answered, with no ms and no good or slow

### Requirement: CON-370 A clean switch between connections
One worker SHALL start and stop sing-box. Starting another connection SHALL stop the running sing-box, wait until it has
ended, and only then start the new one; two sing-box routes SHALL never run at once and a retry of the old route SHALL
never start after the switch. No network lock SHALL be held while sing-box stops or starts. A failed new start SHALL
show its state and reason (Retrying, CON-366), and the page SHALL stay free.

#### Scenario: Use while another runs
- **GIVEN** connection A is in use
- **WHEN** the owner presses play on B
- **THEN** the log shows A's sing-box stopped before B's starts, and at no time do two run

#### Scenario: The new start fails
- **WHEN** B's sing-box ends at once
- **THEN** A stays stopped, B is Retrying with its reason, and every request still answers at once

### Requirement: CON-371 Connected means traffic passes
A network check SHALL pass only when, through the route and within `network_timeout`, `network_probe` answers 2xx. The
status SHALL be Connecting before the first result, "sing-box is up but no traffic passes" with the host and reason after
a failed check, and after a passed one Connected with the probe's ms, only if Claude and Codex answer too (CON-437).
Only probe hosts and a short reason SHALL be shown or logged.

#### Scenario: sing-box runs, the tunnel is dead
- **GIVEN** sing-box listens but closes every connection
- **WHEN** the checks run
- **THEN** the status is never Connected; it says no traffic passes, with the host and the reason

#### Scenario: A route that reaches only the light address
- **WHEN** www.gstatic.com answers through the route but api.anthropic.com does not
- **THEN** the status is not Connected and its reason names api.anthropic.com

### Requirement: CON-372 Claude and Codex take the route, Dalan never does
While a connection is on, every Claude Code and Codex process of the console SHALL get the proxy variables with one
loopback address and `NO_PROXY` with the `network_direct` hosts. It SHALL be an `http://` address
that keeps its port as long as the console runs. sing-box SHALL send the `network_direct` hosts direct. After Stop new
processes SHALL get no proxy variables, and the address SHALL lead straight out for those that still have it.

#### Scenario: Use another connection
- **WHEN** a Claude terminal runs and the owner presses play on another connection
- **THEN** its proxy address still answers and leads to the new route

#### Scenario: Stop
- **WHEN** the owner stops the network
- **THEN** the next Claude and Codex turns have no proxy variables

#### Scenario: A turn that runs while the owner presses Stop
- **GIVEN** a Claude in the middle of a turn that started on the connection
- **WHEN** the owner presses Stop
- **THEN** its next request through the same address goes out direct, and after another start through the new connection

#### Scenario: The connection is on but down
- **WHEN** the tunnel of the connection in use is down
- **THEN** the address stays closed and nothing goes out direct

#### Scenario: A SOCKS system proxy
- **GIVEN** the system proxy is a SOCKS one, which Claude Code does not support
- **WHEN** the owner uses System proxy
- **THEN** Claude and Codex still get an `http://` address

### Requirement: CON-373 A dead tunnel is never given up
While no check passes, the route SHALL stay closed and Retrying with the last reason, and `network.log` SHALL hold each try
and each new reason once, without a link, UUID, key or password. A route SHALL be restarted only when the tunnel itself
carries nothing, never for an AI's answer.

#### Scenario: The server never carries traffic
- **WHEN** every check fails
- **THEN** the status is never Connected, the tries go on, and nothing goes out direct

#### Scenario: Traffic passes, but no AI
- **WHEN** `network_probe` answers through the tunnel and the AI addresses do not
- **THEN** the route is not restarted or stopped; it stays up and is checked every `network_interval`

### Requirement: CON-374 The reasoning gauge sits before the model
The message box SHALL show the reasoning gauge just before the model chip, after Summarize and clear, mirrored in
Persian. It SHALL never touch Send, Stop or another control, and the tools row SHALL fit 320 px, 390 px and 740×360
with no sideways scroll. The gauge's behaviour SHALL stay as CON-352 to CON-354 say.

#### Scenario: An iPhone
- **WHEN** the owner opens a Claude chat on a 390 px phone, in English or Persian, idle or busy
- **THEN** the order is Summarize and clear, the gauge, the model, then Send, on one centre line, with no overlap

### Requirement: CON-375 The main session picks a thread's account, model and effort
A hand MAY name `account`, `model` and `effort`; the model decides the engine (CON-291). With no model the router picks
it (CON-401, CON-403); with no effort, the router's effort for that model; with no account, the resource manager's
(CON-404). A named account SHALL count as picked by hand. An account not added for that engine, a model that is off or
an unknown effort SHALL be refused with the reason.

#### Scenario: Photo work on its own model
- **WHEN** the main session hands `{"title": "Photos", "task": "...", "model": "claude-sonnet-5-5", "effort": "low", "account": "astra"}`
- **THEN** the thread starts with `--model claude-sonnet-5-5`, effort low, on the account `astra`

#### Scenario: Refused
- **WHEN** a hand names the account `nope` or a model that is off
- **THEN** no task is queued and the main session is told the reason

### Requirement: CON-376 The main session changes a thread's setup
`[[console:control]] {"title", "action": "setup", "account", "model", "effort"}` (at least one) SHALL change a
thread's setup, checked as CON-375. A new account SHALL move the thread, and its task a limit paused, or that stopped by
itself or failed, SHALL go on once where it stopped (CON-327); a stop by the owner or the main session waits for
`continue`. A model or effort SHALL apply from the next turn. `account` SHALL be an action of the main session too.

#### Scenario: Switch and continue
- **GIVEN** the thread `Wall` is limited on `rs1`
- **WHEN** the main session writes `[[console:control]] {"title": "Wall", "action": "setup", "account": "rs2"}`
- **THEN** `Wall` goes on once on `rs2` in the same session and the main session is told

#### Scenario: A new model for the next turn
- **WHEN** the main session sets `{"model": "claude-sonnet-5-5", "effort": "low"}` on a thread
- **THEN** the thread's next turn runs on them

### Requirement: CON-377 The main session reads accounts, usage and models
A line `[[console:usage]]` in a project main session's answer SHALL be taken out, and the console's next message SHALL
list each Claude and Codex account (name, label, default, 5-hour and 7-day use with reset or why unknown, band), the
models that are on with tier and capabilities, each engine's efforts, the routing rules, the places now, the CON-412 history and `thread_limit_warn`, from the numbers the console keeps
(CON-319). It SHALL never hold a token, key or path.

#### Scenario: Ask
- **WHEN** the main session answers `Checking.` and `[[console:usage]]`
- **THEN** the chat shows `Checking.` and the next console message lists the accounts with their usage and band, the
  models with their tiers and the efforts

### Requirement: CON-378 A thread's account near its limit
When a working thread's account passes `thread_limit_warn` percent (default 90; 0 turns it off) of its 5-hour or 7-day
window, read from the numbers the console already keeps, its main session SHALL be told once per account, window and
reset, with the percent, the reset and the `setup` line to move it. A usage limit SHALL stay the one report of CON-327,
never a second line.

#### Scenario: 92 percent
- **GIVEN** `thread_limit_warn` is 90 and the thread `Big` works on `rs1`
- **WHEN** `rs1`'s 5-hour window reads 92%
- **THEN** the main session is told once that `Big`'s account `rs1` is at 92% with its reset, and it may move it

### Requirement: CON-379 The orchestrator knows the setup lines
The main session's rule SHALL name the hand's `account`, `model` and `effort`, the `setup` control, the
`[[console:usage]]` line and the near-limit report, with an example (photo work handed to a thread on another model with
high effort).

#### Scenario: The rule
- **WHEN** a main session starts, on Claude or Codex
- **THEN** its rule holds `"account"`, `"model"`, `"effort"`, `setup` and `[[console:usage]]`

### Requirement: CON-380 The message bar's buttons never touch
In the message bar, the visible controls (Compact, effort, model chip, dictation, Send, Stop) SHALL be at least
`--space-s` (8px) apart at every screen width, and Send or Stop SHALL be at least `--space-m` (16px) from the model chip.
When room is short the model name SHALL be cut with "…" before any gap shrinks. Send and Stop SHALL be 40px or more.

#### Scenario: A narrow phone
- **GIVEN** a chat at 320px wide, in Persian or English
- **WHEN** the message bar shows Compact, effort, the model chip and Send
- **THEN** no two are closer than 8px, the model chip is 16px or more from Send, and nothing leaves the screen

### Requirement: CON-381 The console keeps its own copy of every file of a chat
The console SHALL keep a protected copy of every file in the chat, with its metadata, for download and history. An upload SHALL also have an editable working copy for the agent. Files SHALL survive restarts, engine changes and deletion of their source. The console SHALL remove the oldest files beyond `files_total_mb` (5000) and remove files older than `files_keep_days` (0 = forever), but never a file of a task (CON-577).

#### Scenario: Original deleted
- **GIVEN** an agent attached `report.pdf` from a worktree
- **WHEN** the worktree and the original are deleted and the console restarts
- **THEN** the chat still lists `report.pdf` and it still downloads

#### Scenario: Cap
- **WHEN** the store passes `files_total_mb`
- **THEN** the oldest files go first and the newest stays

### Requirement: CON-382 An agent gives a file with the attachment line
A line `[[console:attachment]] {"path", "name"}` in an answer SHALL be taken out of the shown text, also while it streams, and its file shown under the answer, at most `attach_max` per answer. The console SHALL tell the agent each result; the answer to that message gives no file, unless the console asked a thread to fix a refused one (CON-430). Every engine's prompt SHALL say a file the owner asks for is given with this line, never only a path.

#### Scenario: Two files
- **WHEN** an answer has two attachment lines for `report.pdf` and `chart.png`
- **THEN** the chat shows the text with a PDF preview and an image, no raw line, and the agent is told both were registered

#### Scenario: Refused
- **WHEN** a line names `/home/u/.ssh/id_rsa`
- **THEN** nothing is attached and the agent is told "not allowed" with the reason

#### Scenario: A thread's file
- **WHEN** a thread attaches `out.zip`
- **THEN** the thread receives confirmation and its main chat shows the file under the thread's name

#### Scenario: A line split while streaming
- **WHEN** the line arrives in several streamed pieces
- **THEN** no piece of the line or of a working path reaches the page

#### Scenario: Original download stays unchanged
- **GIVEN** the owner uploaded a document and the engine received a working copy
- **WHEN** the engine edits its copy
- **THEN** the chat still downloads the original and the agent can attach the changed version

### Requirement: CON-383 What an agent may attach
The path SHALL resolve (symlinks followed) to a regular, non-empty file of at most `attach_mb` (50) MB inside the project folders, a git worktree of their repositories, the session's folder, the console's files folder (CON-423) or `attach_dirs`. Secrets, the console's folder and the agents' own folders SHALL never be attached, in any folder. The type its name claims SHALL match its first bytes. The path SHALL never reach the page.

#### Scenario: Symlink escape
- **GIVEN** `out/link.txt` in the project is a symlink to `/etc/passwd`
- **WHEN** an agent attaches it
- **THEN** it is refused as outside the allowed folders

#### Scenario: Name lies
- **WHEN** `x.png` holds a ZIP
- **THEN** it is refused: the content does not match its type

### Requirement: CON-384 Uploads of many files for both engines
The box SHALL take several files (📎, drop, paste, camera), at most `upload_max_files` (10), any type but `upload_deny_ext`, up to `upload_mb`, each checked by its first bytes and shown with a remove button until sent. The agent SHALL get each file's path in the message (`Attached file: <path>`), so Claude and Codex can read, analyse and edit it. A sent file SHALL belong to its chat.

#### Scenario: A PDF and a photo
- **WHEN** the owner sends a PDF and a photo with a question
- **THEN** both are in the chat's files, the user's bubble shows both, and the agent has both paths

#### Scenario: Too many or denied
- **WHEN** an 11th file is added, or `setup.exe`
- **THEN** it is refused with a short reason

#### Scenario: A pasted ZIP
- **WHEN** the owner pastes a ZIP in the main chat, a thread or Tasks and the event provides it only in `clipboardData.items`
- **THEN** it uploads through the existing file chip with the same limits and checks as 📎

#### Scenario: File and text
- **WHEN** a paste supplies files in `clipboardData.files` or `clipboardData.items` and the text is only an attached file's name or local address
- **THEN** each file appears once, including a file supplied in both lists, and the repeated text is omitted
- **AND** if the paste instead includes message text, the message text is kept

#### Scenario: The paste event has no readable file
- **WHEN** the paste event declares files but provides no file to upload
- **THEN** one toast in the active language directs the user to attach with 📎
- **AND** a name supplied as ordinary text with no file indicator pastes normally

### Requirement: CON-385 Downloads are safe
`GET /api/file?id=` SHALL need the console login and a chat the owner may open, and send `nosniff` and a `Content-Disposition`. Only a PNG, JPEG, GIF, WebP or PDF (by first bytes) MAY be shown inline; anything else, SVG and HTML included, SHALL download as `application/octet-stream` with `Content-Security-Policy: sandbox`. Nothing SHALL go to another host (Rule 7).

#### Scenario: HTML never runs
- **WHEN** a file `page.html` is opened with `inline=1`
- **THEN** it comes as a download, not as a page

#### Scenario: No login
- **WHEN** the link is opened with no console login
- **THEN** it is refused

### Requirement: CON-386 The chat shows a file
An image SHALL show in the chat and open large (full screen, zoom, Download, Share). A PDF SHALL show a preview with
Open (full screen), Download and Share. Any other file SHALL be a card: an icon of its kind, the name, kind, size, and Download
(and Share where the device has the Web Share API). It SHALL use the design system (the button variants, tokens, logical
properties), work on a phone and a desktop, in Persian and English, light and dark.

#### Scenario: Phone
- **WHEN** a 390px phone opens a chat with a PDF and a PNG
- **THEN** both show with no sideways scroll, and Download is a 32px button

### Requirement: CON-387 A chat's files
The chat options SHALL have **Files**: a list of the files of this chat, received and sent, each with its icon, name, size, time, a
received or sent badge, and Open and Download; with an empty state.

#### Scenario: Main chat
- **WHEN** the owner opens the attachment menu in a project's main chat, which has no header menu (CON-216)
- **THEN** Files opens that chat's list on both phone and desktop

#### Scenario: Open the list
- **WHEN** the owner opens Files in a chat that got one upload and one attachment
- **THEN** both are listed, newest first, each with its direction

### Requirement: CON-400 A hand carries a task spec
A hand MAY carry a task spec: `id`, `category`, `needs` and `preferred` (capabilities), `complexity`, `risk`, `scope`,
`workload`, `accept`, `deliverables`, `tdd`, `touches`, `why`, `engine`, `preferred_model`, `preferred_effort`. The
console SHALL refuse a bad value and name each bad field once; after `route_fix_tries` refusals it drops a bad soft one. A hand with no
`category`, `complexity` or `risk` SHALL run on `route_missing`, on the thread's engine. Old tasks SHALL keep working.

#### Scenario: A hand with no spec
- **WHEN** the main session hands `{"title": "Fix", "task": "…"}`
- **THEN** the task is queued on the standard tier with medium effort, on `thread_engine`, and its route reason says it had no spec

#### Scenario: A bad field
- **WHEN** a hand has `"complexity": "huge"`
- **THEN** the hand is refused, and the message names the bad field once

### Requirement: CON-401 No silent inheritance of the main chat's setup
A new thread SHALL run the model and effort the router picked (CON-403), or the model and effort its hand names; it
SHALL never take the main chat's model or effort because the hand named none. Its account SHALL be chosen when it
starts (CON-404).

#### Scenario: The main chat runs a strong model
- **GIVEN** the main chat runs `opus` on max effort
- **WHEN** it hands a task with `"category": "edit", "complexity": "low"`
- **THEN** the thread starts on a cheap-tier model with low effort, not on `opus` max

### Requirement: CON-402 The model catalog
The router SHALL know only models that are on, on an engine that is on and installed. Each model SHALL have its engine, its own efforts (none when free or local), a
tier from `model_tiers` and capabilities from `model_caps`. Only known coding families SHALL default to `code`,
`reasoning`, `frontend`, `docs` and `tests`; `image` or `persian` SHALL come only from `model_caps`. A model with no
tier SHALL be used only when a hand or a rule names it.

#### Scenario: No model makes pictures
- **GIVEN** `model_caps` gives no model `image`
- **WHEN** a hand has `"category": "image"`
- **THEN** it is refused with the reason that no model that is on has the capability `image`

### Requirement: CON-403 Routing by capability and size
The router SHALL pick, in code, ordered models and an effort per task: the larger of `complexity` and `risk` sets the
lowest tier and the effort (CON-421). The owner's `project_route_rules`, then `route_rules`, SHALL apply: `required`
filters, `preferred` orders. The cheapest enough tier SHALL come first, never one below the lowest unless the hand pins
the model. The effort SHALL be one the model supports. Every pick SHALL have a short reason.

#### Scenario: A small edit
- **WHEN** a hand has `"category": "edit", "complexity": "low", "risk": "low"`
- **THEN** the thread runs a cheap model with low effort

#### Scenario: A complex architecture task
- **WHEN** a hand has `"category": "architecture", "complexity": "high", "risk": "high"`
- **THEN** the thread runs a strong model with high effort and the reason says why

#### Scenario: Preferred against required
- **GIVEN** the rule `{"category": "copy", "engine": "codex", "mode": "preferred"}` and Codex has no room
- **WHEN** a hand has `"category": "copy"`
- **THEN** the task runs on a fitting Claude model
- **AND** with `"mode": "required"` it waits for Codex instead

### Requirement: CON-404 One resource manager for every project
The console SHALL read each account's room from the numbers it keeps, never with a network call under its lock: the
lower of the 5-hour and 7-day room. Old (`quota_fresh`), stale or failed numbers SHALL be unknown, never room. Each
account SHALL be in a band (full, low, mid, high, unknown) with `quota_hysteresis`. The account SHALL be chosen when
the task starts, under the queue's lock, for all projects; only work occupying a place SHALL count against its account (CON-479).

#### Scenario: Two tasks, one place
- **GIVEN** one account in the mid band and two queued tasks from two projects
- **WHEN** the queue moves
- **THEN** exactly one task starts on it and the other waits

#### Scenario: Old numbers
- **GIVEN** an account with no known exhaustion whose numbers are older than `quota_fresh`
- **THEN** it is unknown: at most `quota_unknown_slots` tasks run on it and it never counts as having room

### Requirement: CON-405 The number of threads follows the room
The places for threads SHALL be the lower of `thread_max` and a number from the bands: `slots_many` with three or
more accounts in mid or high, `slots_two` with two, `slots_one_high` with one high, 1 with one mid or only low,
`quota_unknown_slots` when none is known, and 0 when every account is full. A free or local model SHALL need no room.
A lower number SHALL only hold new starts back.

#### Scenario: Three full, one at 20 percent
- **GIVEN** four accounts, three full and one with 20 percent room
- **WHEN** four tasks are queued
- **THEN** one task runs and the others wait

#### Scenario: Three healthy accounts
- **GIVEN** three accounts with more than 50 percent room and `thread_max` 4
- **THEN** four tasks run at once

### Requirement: CON-406 Completion first
The console SHALL start queued tasks in this order: priority (a task queued longer than `queue_aging` seconds counts one
priority higher, per period), then a task that goes on (resume), then a task more tasks wait for, then age. When the
only room is in the low band, only a task that goes on SHALL start there. When no fitting account has room, the task SHALL
stay queued with the reason and the earliest reset, and start by itself when a reset gives room.

#### Scenario: Finish first
- **GIVEN** one account in the low band, a stopped task queued to go on and a new task of higher age
- **THEN** only the task that goes on starts

### Requirement: CON-407 A strict task graph
A task SHALL start only when every prerequisite is done. A failed, cancelled or unknown prerequisite SHALL block it,
show the reason and tell the main session once, with the line that frees it. The `unblock` control SHALL drop those
prerequisites of the thread's waiting task. A prerequisite that goes on again SHALL make the task wait again. A cycle
or an unknown title SHALL be refused when handed (CON-144).

#### Scenario: A cancelled prerequisite
- **GIVEN** `B` waits for `A`
- **WHEN** `A` is cancelled
- **THEN** `B` does not start, shows blocked by `A`, and the main session is told once
- **AND** after `unblock` on `B` it starts

#### Scenario: A failed prerequisite goes on
- **GIVEN** `B` is blocked because `A` failed
- **WHEN** `A` is continued
- **THEN** `B` waits for `A` again and starts after `A` is done

### Requirement: CON-408 No parallel edits of the same files
Two tasks in the same folder whose `touches` overlap (one path is a prefix of the other, `.` is all) SHALL never run at
the same time; a task with no `touches` SHALL not wait for this; the later one SHALL wait with the reason.
Each thread SHALL be told to work in its own git worktree and branch
from the fresh main branch, never to switch branches in the shared folder, and to rebase before it merges.

#### Scenario: Waiting with reserved paths
- **WHEN** a thread waits for work outside (CON-479)
- **THEN** it keeps its paths for at most `thread_wait_max` seconds

#### Scenario: Same file
- **GIVEN** `A` touches `src/app.cs` and works
- **WHEN** `B` with `touches: ["src/"]` is ready in the same folder
- **THEN** `B` waits until `A` ends

### Requirement: CON-409 Test-first tasks
A hand with `"tdd": true` SHALL tell its thread the test-first steps: write the test, run it, report
`[[console:tdd]] {"phase": "red", "kind": "assertion", "evidence": "…"}` when it fails for the missing behaviour, write
the code, report `{"phase": "green"}`. A red of another kind, or with empty or placeholder evidence, SHALL not count,
and the thread SHALL be told so. Such a task SHALL be done only after a valid red, then green; else the thread is told, at most twice.

#### Scenario: A build error is not red
- **WHEN** a TDD thread reports `{"phase": "red", "kind": "build"}`
- **THEN** the task records no valid red and the thread is told to make the test fail on the missing behaviour

### Requirement: CON-410 Failover on a limit
When a thread stops on a usage limit and nothing pins its account, the console SHALL move it to an account of its
engine whose fresh numbers show room; else, when nothing pins its model and its needs allow, to a fitting model of the
other engine with a handoff brief; else it SHALL wait for the reset (CON-226). The thread SHALL keep its id, history and audit; a session
id SHALL never be reused across engines.

#### Scenario: Claude full, Codex free
- **GIVEN** a thread on Claude with no pin hits the limit, every Claude account is full and a Codex account has room
- **THEN** the thread goes on, on a fitting Codex model, with the handoff brief, and the main session is told

#### Scenario: Pinned
- **GIVEN** the hand named the account
- **THEN** the thread waits for the reset

### Requirement: CON-411 Escalation
`[[console:control]] {"title", "action": "escalate"}` SHALL move a thread one step up from its next turn: effort up to
high, else the next tier, and only then xhigh or max. The console SHALL do so itself when a task ends unfinished after the
nudges with no new done step, or the checks of CON-409 fail. A failed start is tried again after `route_cooldown`, at
most `route_start_tries` times. One step per dispatch, at most `route_escalate_max` per task; never a pinned effort.

#### Scenario: No progress
- **GIVEN** a thread on a standard model at medium effort
- **WHEN** its turn ends with open checklist steps after two nudges and no step was done
- **THEN** its next turn runs at high effort and the main session is told

### Requirement: CON-412 Routing history
Each task that ends (done, failed or cancelled) SHALL add to `route_stats` its category, complexity, tier, effort, run
time and outcome, kept in the sealed store when its session or thread is archived. An estimate SHALL use a bucket only
after `route_min_samples` runs. The usage report SHALL show the buckets with enough runs. Percentages of a subscription
SHALL never be shown as money or tokens.

#### Scenario: History in the report
- **GIVEN** five done `bug` tasks of medium complexity on the standard tier
- **WHEN** the main session asks `[[console:usage]]`
- **THEN** the report shows that bucket with its runs, done share and median time

### Requirement: CON-415 The orchestrator plans with a task spec
The main session's rule SHALL ask for the task spec of CON-400 with each hand, say that the console picks the model,
effort and account, how many threads run and when, and give an example of one request split by skill (contract and
tests first, then backend and frontend, then Persian copy) with `after`.

#### Scenario: The rule
- **WHEN** a project's main session starts
- **THEN** its prompt names `category`, `complexity`, `needs`, `after`, `tdd` and `[[console:tdd]]`

### Requirement: CON-413 Inspect a decision
The thread checklist SHALL disclose the effective setup, specialization, route reason, dependency and quota waits, retry time if known, escalation, transfer and TDD state in both languages.

#### Scenario: Mobile
- **WHEN** a waiting thread is inspected on a phone
- **THEN** details wrap inside the dialog and the session list remains compact

### Requirement: CON-414 Edit routing
Settings SHALL expose automatic routing, the main session's move near a limit (CON-420), global and project preferences and requirements, model ratings, quota bands and concurrency settings. Existing manual controls SHALL remain available. The API SHALL reject invalid policy before saving it.

#### Scenario: Invalid thresholds
- **WHEN** low is greater than high
- **THEN** the policy stays unchanged

### Requirement: CON-417 The summary question says its cost
Before a manual summary (CON-272, or `/compact` typed in a Claude or Codex chat) the console SHALL ask in its own box: what happens,
that earlier messages cannot return to the model's memory, that the account's limit pays for reading the context again,
and its size in tokens or "unknown", with no price. Cancel SHALL be focused and nothing sent until the red button.

#### Scenario: A tap by mistake
- **GIVEN** an open Claude chat with 50,000 tokens of context
- **WHEN** the owner taps Summarize and clear
- **THEN** the box shows the effect, the cost and "50k" tokens, with Cancel focused
- **AND** Enter, Escape or Cancel closes it and nothing is sent

#### Scenario: Unknown size
- **GIVEN** a Codex chat, which has no context size
- **WHEN** the owner taps Summarize and clear
- **THEN** the box says the context size is unknown

### Requirement: CON-418 The main session's model is the owner's
Inside a conversation the console SHALL run every turn of a main session, from the owner or from the console, on the
model and effort the chat shows. It SHALL never pick another one by the text, size or risk of a message. A pick SHALL
hold from the next turn, whoever starts it. Only the owner's pick or CON-420 changes the model.

#### Scenario: A simple question
- **GIVEN** a project's main session on `opus` with medium effort
- **WHEN** the owner asks a short question and then a thread reports to it
- **THEN** both turns run on `opus` with medium effort, in the same Claude process

#### Scenario: A pick before a console message
- **GIVEN** the owner picks `sonnet` in that chat
- **WHEN** the next message comes from a thread
- **THEN** that turn runs on `sonnet`

### Requirement: CON-419 No default in the main session
The model and effort pickers SHALL offer only real models and levels, never "default". A main session with a stored or
sent `default` SHALL run on its engine's strong model (the first strong one of the model tiers that is on, never a
local one) with medium effort where the model has it, and SHALL show it. With no strong model known, the engine's own
default runs and the button shows the model it reports.

#### Scenario: A stored default
- **GIVEN** a main session kept on `default` by an older version
- **WHEN** it opens
- **THEN** it runs with `--model opus --effort medium` and its state says so

#### Scenario: The pickers
- **WHEN** the owner opens the model menu or the effort gauge
- **THEN** no row or button says default

### Requirement: CON-420 The main session moves before its limit
When the account of a project's main session has used `main_limit_switch` percent, or is limited, the console SHALL move
the session, at a turn's start or after a turn the limit cut: to the roomiest account of its engine with the same model,
else to the other engine's strong model on an account with fresh room, else it waits (CON-226). It SHALL never move to
a weaker tier. The chat SHALL say the account and model. A cut turn SHALL go on there once.

#### Scenario: Same engine first
- **GIVEN** a main session on `opus`, its account at 97 percent, and another Claude account at 10 percent
- **WHEN** the owner sends a message
- **THEN** the turn runs on `opus` on the other account and the chat shows a line with it

#### Scenario: The other engine
- **GIVEN** every Claude account is full and a Codex account has room
- **WHEN** the main session hits its limit
- **THEN** it goes on, on the strong Codex model, never on a standard or cheap one

#### Scenario: Not near
- **GIVEN** its account is at 60 percent and another is at 0
- **WHEN** the owner sends messages
- **THEN** the session stays where it is

### Requirement: CON-421 Effort by category
The router SHALL set the effort from the larger category of `complexity` and `risk`: low, medium or high. A strong model
SHALL run at medium or above. The router SHALL never pick xhigh or max by itself: they come only after a try at high
failed or got stuck (CON-411), or when the hand or an owner's rule names them. An effort the hand names SHALL be kept.

#### Scenario: Normal work on a strong model
- **WHEN** a task with medium complexity and low risk runs on a strong model
- **THEN** its effort is medium

#### Scenario: Hard and risky work
- **WHEN** a task has high complexity and high risk
- **THEN** its effort is high

#### Scenario: Asked by name
- **WHEN** a hand has `"effort": "xhigh"`
- **THEN** the thread runs at xhigh

### Requirement: CON-422 A Codex thread works with git and GitHub
A Codex thread SHALL fetch, commit, push and use `gh` in its project's repositories and worktrees, as a Claude thread does. The console SHALL start it with a permission profile in its launch arguments: Codex's workspace sandbox, the network, and write access to its project's git folders. `.git/config` and `.git/hooks` SHALL stay read-only, and Dalan's folder and the engines' sign-in files unreadable. Any other Codex chat SHALL keep the plain sandbox. The owner's `config.toml` SHALL not change.

#### Scenario: Push from a thread
- **GIVEN** a project whose folder is a git repository
- **WHEN** a Codex thread starts
- **THEN** its profile has the network on, `.git` writable with its `config` and `hooks` read-only, and asks no approvals

#### Scenario: Secrets
- **WHEN** a Codex thread runs with the PC's sign-in or a named account
- **THEN** its commands cannot read `~/.config/dalan`, `~/.aws`, `~/.gnupg`, `~/.kube` or an engine's sign-in file

#### Scenario: The owner's own Codex chat
- **WHEN** the owner sends a message in a Codex chat that is not a thread
- **THEN** Codex runs with `codex_sandbox`, no network and a read-only `.git`

#### Scenario: No profile
- **WHEN** Codex is older than 0.179.0, the PC runs Windows, or `codex_sandbox` is not `workspace-write`
- **THEN** a thread keeps the plain sandbox too

#### Scenario: A forged pointer
- **GIVEN** a project folder whose `.git` file names a folder that does not know it
- **WHEN** a Codex thread starts
- **THEN** that folder is not writable

### Requirement: CON-423 A thread hands its files to its main session
A file a thread attaches SHALL reach the owner and its main session, also from a git worktree of the project outside its folder or from the console's files folder. The thread's report SHALL name a working copy the main session can read, attach and hand to another thread. A main session and its threads MAY attach each other's stored files; another project's chat SHALL not. The page SHALL never show the copy's path.

#### Scenario: A patch in the files folder
- **WHEN** a thread writes `site.patch` in the console's files folder and attaches it
- **THEN** the owner can download it in the main chat and the main session's report names its copy

#### Scenario: On to another thread
- **WHEN** the main session names that copy's path in a new thread's task
- **THEN** the thread gets the whole path and can read and attach the file, and the page shows only its name

#### Scenario: Another project's chat
- **WHEN** a chat of another project attaches that copy
- **THEN** it is refused: the upload belongs to a different chat

### Requirement: CON-424 Stable connection rows
Each connection SHALL place kind, ping and whether it is in use in one wrapping group below the name. Test ping, in the head and in each row, SHALL stand at the inline-start edge of its box's content and the other actions at the inline-end edge, on one centre line where they fit; else they wrap as whole buttons. The list SHALL accept more than ten entries by default.

#### Scenario: Phone
- **WHEN** an active and idle connection have different name lengths
- **THEN** their badge groups share the same starting edge and the header has no count

#### Scenario: Test ping
- **WHEN** the page shows in English, or in Persian
- **THEN** every Test ping button touches the left, or the right, content edge of its box, with no sideways scroll at 320 px

### Requirement: CON-425 Clear network logs
The console SHALL ask in its dialog before removing the current and rotated network logs and writing a timestamped log cleared entry.

#### Scenario: Read after clearing
- **WHEN** the owner confirms and reloads the report
- **THEN** no older line returns

### Requirement: CON-426 Local program progress
A local sing-box install or update SHALL show its step on its own button at once, with the download's percent when the size is known, and no panel elsewhere on the page. A page opened during a run SHALL show the same progress. Each step and the outcome SHALL be in the network log. A download that brings no data for `network_stall_timeout` (30 s) or an install longer than `network_install_timeout` SHALL end with a named reason in a toast and in the log.

#### Scenario: Update runs
- **WHEN** the owner presses Update
- **THEN** the disabled button says Downloading with its percent, then Installing, and no panel opens in Connections

#### Scenario: Download stalls
- **WHEN** GitHub sends nothing for `network_stall_timeout` seconds
- **THEN** the update ends, the button is ready again and the log says it stalled and after how long

#### Scenario: Page opened again
- **WHEN** the page is loaded again while the update runs
- **THEN** the button shows the running step

### Requirement: CON-427 One network status badge
Settings › Network SHALL show the state (Off, Connecting, Connected, Only Claude or Codex works, Neither works, No traffic, Retrying, Stopped, Offline or no answer) in exactly one badge beside the page's title, and nowhere else on the page. The active connection's row SHALL hold the reason of a problem beside its button (CON-444). The other settings pages SHALL not show the badge.

#### Scenario: Off
- **WHEN** no connection is in use
- **THEN** the badge says Off once, no row has a reason, and there is no Connection status section

#### Scenario: A stopped route
- **WHEN** the route stopped
- **THEN** the badge is a red "Stopped", and the active connection's row says why and offers play

#### Scenario: Narrow phone
- **WHEN** the badge does not fit beside the title at 320 px
- **THEN** it stands under the title on the title's own edge and nothing scrolls sideways

### Requirement: CON-428 Plain words from sing-box
The console SHALL cut terminal colour and control codes from sing-box's output before it is shown or written to the network log, and from older log lines when they are read.

#### Scenario: A coloured refusal
- **WHEN** sing-box writes `ESC[31mFATAL ESC[0m[0000] decode config at stdin: …`
- **THEN** the page and the log hold the words without `[31m` or `[0m`

### Requirement: CON-429 A thread has its own folder for the files it hands over
Each thread, on Claude or Codex, SHALL have its own folder in the console's files folder, writable by both engines, outside every repository and kept when its worktree goes. Every task SHALL name it. Only that thread MAY attach from it, with CON-383's checks. The page SHALL never show its path. Old files of a thread not at work SHALL go by `files_keep_days` and `files_total_mb`. `/tmp` as such SHALL stay refused.

#### Scenario: Handed over by both engines
- **WHEN** a Claude thread and a Codex thread each write a file in the folder their task names and attach it
- **THEN** the owner can download both, the main session is told each task is done, and the repository has no new file

#### Scenario: Another chat's folder
- **WHEN** a chat attaches a file from another thread's folder
- **THEN** it is refused: it belongs to a different chat

#### Scenario: Secrets and links
- **WHEN** a thread attaches `.env`, or a symlink to a file outside, from its own folder
- **THEN** both are refused

#### Scenario: Old files
- **GIVEN** `files_keep_days` is 1 and an ended thread's folder holds a file of three days ago
- **WHEN** the store is cleaned
- **THEN** the file is gone

### Requirement: CON-430 A thread fixes a refused file before its task is done
A refused file SHALL go back to its thread with its name, the reason and the folder of CON-429, and the answer MAY attach it again, at most `attach_retries` (2, 0 to 10) times. With no new line or no try left, the task SHALL fail with the name and the reason. The report SHALL say each file's last result. A blocker's reason (CON-411) on the line after its marker SHALL count.

#### Scenario: Fixed
- **GIVEN** a thread attached a file of a worktree it had removed
- **WHEN** the console refuses it and the thread writes it in its folder and attaches it again
- **THEN** the owner gets the file and the task is done

#### Scenario: Never fixed
- **GIVEN** `attach_retries` is 2
- **WHEN** a thread attaches the missing file in every answer
- **THEN** it is asked twice, then told no try is left, and the task fails with the file's name and reason

### Requirement: CON-431 The link picks its program
The console SHALL run a connection with the XHTTP transport (`xhttp` or `splithttp`) on Xray and every other V2Ray or SSH
connection on sing-box, with no choice for the owner. Xray SHALL run as sing-box does: a listener on 127.0.0.1 with a free
random port, its config on stdin and never in an argument or a file, `network_direct` hosts direct, no OS route changed.
Checks, retries, start, stop, restore after a restart, ping and the log SHALL work the same for both.

#### Scenario: Other links stay
- **WHEN** a ws, grpc, httpupgrade, http, quic or tcp link is used with Xray installed
- **THEN** sing-box runs it with the same config as before

#### Scenario: Switch between programs
- **WHEN** a sing-box connection runs and the owner presses play on an XHTTP one
- **THEN** sing-box ends before Xray starts, two never run at once, and the proxy address of running Claude and Codex processes stays the same

#### Scenario: Console restart
- **WHEN** the console starts with an XHTTP connection in use
- **THEN** Xray starts again and the real check decides the state

### Requirement: CON-432 XHTTP link options
For an XHTTP link the reader SHALL keep host, path, mode, `extra`, flow, `encryption` and Reality's sni, fp, pbk, sid, spx
and pqv. `extra` SHALL be a JSON object, URL-encoded once or more, up to `network_extra_decodes` (2) further decodes and
`network_extra_kb` (16) in size. Only XHTTP's client options SHALL pass from it: never a listener, file, socket option,
dialer or certificate. An `extra` that is not a JSON object SHALL be refused with a sentence that names it.

#### Scenario: Encoded twice
- **WHEN** a link holds the same `extra` encoded once or twice
- **THEN** both give the same connection

#### Scenario: Broken extra
- **WHEN** `extra` is not valid JSON after the last decode, or is too large
- **THEN** nothing is saved and the page says the link's `extra` part is not valid, without showing any of it

#### Scenario: Empty host
- **WHEN** `host=` is empty
- **THEN** the link is accepted and the config has no host

### Requirement: CON-433 Xray beside sing-box
Settings › Network SHALL show one row each for sing-box and Xray: its version or "not installed", and Install or Update,
with the progress, time limits and errors of CON-426 on the pressed button. Xray SHALL come only from the latest stable
XTLS/Xray-core release for this OS and CPU, only on the owner's press, without elevation, and only after its SHA-256
matches the release's digest. One install SHALL run at a time.

#### Scenario: Archive
- **WHEN** the verified archive is opened
- **THEN** only the one program file is read, a link or another path is refused, and it runs its version before it replaces the old program

#### Scenario: Digest does not match
- **WHEN** the downloaded archive's SHA-256 differs from the release's
- **THEN** nothing from it runs or is installed, the earlier program stays and the log says so

#### Scenario: XHTTP link without Xray
- **WHEN** the owner adds an XHTTP link and Xray is not installed
- **THEN** the connection is saved but not in use, its row says in one sentence that it needs Xray with an Install Xray button, and there is no error

#### Scenario: Xray without sing-box
- **WHEN** only Xray is installed
- **THEN** an XHTTP connection works

### Requirement: CON-434 Remove a network program
Each program row SHALL offer Remove for the console's own copy, never for one on PATH. It SHALL ask in the console's dialog
and name the saved connections that will not work without it. While the connection in use runs on it, Remove SHALL be
refused by the page and by the console, naming that connection and asking to stop or switch first.

#### Scenario: In use
- **WHEN** the owner presses Remove on the program of the connection in use
- **THEN** the dialog says which connection uses it, nothing is removed and the tunnel stays up

#### Scenario: Saved connections need it
- **WHEN** idle connections need the program and the owner confirms
- **THEN** the program goes, the connections stay in the list and offer Install again

### Requirement: CON-435 A config that current Xray accepts
The console SHALL write Xray's outbound in its flat form (`address`, `port` and the user's fields directly in `settings`)
and only fields that the latest stable Xray and the oldest supported one (v26.10.21) both read. A connection saved by an
earlier console SHALL work without being added again. An imported Xray JSON SHALL be read in the nested and the flat form.
CI SHALL run the real program at the latest stable release and at the oldest supported version.

#### Scenario: The latest official release
- **WHEN** CI adds a VLESS, Reality and XHTTP link (empty host, path `/`, mode `auto`, `extra` encoded twice, fp, sni, pbk, sid, spx) on the latest stable Xray
- **THEN** Xray accepts the config and a page loads through the connection

#### Scenario: Saved before the update
- **GIVEN** a connection that console 2.206.0 saved
- **WHEN** the owner updates the console and presses play
- **THEN** it runs on Xray v26.12.22 with no change by the owner

### Requirement: CON-436 An Xray that is too old
When the installed Xray is older than the oldest supported version, an XHTTP connection SHALL be saved but not put in use,
and its row SHALL say in one sentence that it needs a newer Xray, with the Update Xray button. A start SHALL be refused with
the same sentence, and the route in use SHALL stay.

#### Scenario: Old Xray
- **GIVEN** Xray v26.3.27 is installed
- **WHEN** the owner adds an XHTTP link
- **THEN** it is in the list, not in use, with "press Update Xray" and that button; after the update play works

### Requirement: CON-437 Connected means Claude and Codex answer
The status SHALL be Connected (green) only when each address of `network_probe_ai` answers through the tunnel and does not
refuse it: a status 403 or 451 is refused, any other status is reached. An address MAY carry its program's name
(`claude=https://…`, `codex=https://…`); one without a name counts for both. The check SHALL send no token.

#### Scenario: Google answers, Claude and Codex refuse
- **WHEN** `network_probe` answers 204 and both AI addresses answer 403 through the tunnel
- **THEN** the status is not Connected; it says that Claude and Codex do not work

#### Scenario: Both answer
- **WHEN** both answer 405 or 401
- **THEN** the status is Connected with the probe's ms

### Requirement: CON-438 A system VPN in the way is named
When the route has a problem and a system VPN answers for every address (CON-369), the row in use SHALL say in one
sentence that the connection runs inside the system VPN and that turning the VPN off is worth a try. The console SHALL
never change or go around the system VPN.

#### Scenario: A problem with the VPN on
- **WHEN** Claude does not answer through the tunnel and the system VPN is on
- **THEN** the reason is followed by the sentence about the VPN

#### Scenario: Connected with the VPN on
- **WHEN** Claude and Codex answer
- **THEN** nothing is said about the VPN

### Requirement: CON-440 Claude and Codex each have their reason
When only one program works the badge SHALL name it, and when none works it SHALL say so. The row in use SHALL say in one
short sentence per program why it does not work, with the host: the server's country is refused, the server's address is
refused, or no answer. The log SHALL hold each program's result with the host, the status and the reason, never the
remote text.

#### Scenario: Only one works
- **WHEN** api.anthropic.com answers 405 and chatgpt.com answers 403 with `unsupported_country_region_territory`
- **THEN** the badge says that only Claude works, and the row says that chatgpt.com does not accept the server's country

### Requirement: CON-439 The log says Stop
The network log SHALL call the owner's Stop "stop" and a move to a connection "use".

#### Scenario: Stop
- **WHEN** the owner presses Stop
- **THEN** the log has "action stop" and "route moved to off"

### Requirement: CON-441 The chat holds its place while an answer runs
Every console chat (main, general or thread; Claude or Codex) SHALL follow the end while the reader is there. When the
reader scrolls up more than 24 px, it SHALL hold the view in place until that answer (one turn) ends, whatever is added or
redrawn. It SHALL follow again when the reader returns to the end, the next answer starts, or the owner sends a message.
It SHALL never scroll against a finger or wheel in motion.

#### Scenario: Read the start of a running answer
- **WHEN** the owner scrolls up slowly while text streams, on a phone or a computer
- **THEN** the view stays where they left it through more text, tools, thinking, a thread's report, a loaded image and a taller message box
- **AND** a second text block or tool step of the same answer does not follow again

#### Scenario: A tiny movement
- **WHEN** the view moves a few pixels and stops
- **THEN** new text shows at the end as before

#### Scenario: Back at the end
- **WHEN** the owner scrolls back to the end during the answer
- **THEN** the chat follows new text at once

#### Scenario: The next answer
- **GIVEN** the owner scrolled up and the answer ended
- **WHEN** the next answer starts
- **THEN** the chat goes to the end and follows it

#### Scenario: The transcript is read again
- **WHEN** the page missed events during an answer and draws the chat again
- **THEN** the same message is at the same place on the screen

#### Scenario: A card opened at the end
- **WHEN** the reader is at the end and opens a tool card
- **THEN** the card's head stays in view

### Requirement: CON-442 A thread and a session name their exact model
A thread's card, its own page and a session's card SHALL name the model in its readable form (`Opus 5.6`, `GPT-6.2-sol`),
never "Default model": the one the engine reported; else, or when set later, the thread's; else, for a queued task, the
router's choice now, which SHALL follow the models that are on and a setup command. With no model the text SHALL be "Model
not chosen yet", and "Model not recorded" on an ended thread.

#### Scenario: Queued
- **GIVEN** no free place, and a queued task the router gives to `sonnet`
- **WHEN** the owner opens the threads
- **THEN** its card and its Task routing details name Sonnet

#### Scenario: The choice changes
- **WHEN** the main session sets that thread to `haiku`, or the chosen model is turned off
- **THEN** the card names Haiku, or the router's new choice, before the thread starts

#### Scenario: Nothing chosen
- **GIVEN** a queued task that no model that is on fits
- **THEN** its card says "Model not chosen yet" / «مدل هنوز انتخاب نشده»

#### Scenario: Ended
- **GIVEN** an ended thread whose last answer came from `claude-sonnet-5-6`
- **THEN** its card says `Sonnet 5.6`, also after a restart of the console
- **AND** an ended thread with no record of its model says "Model not recorded" / «مدل ثبت نشده»

### Requirement: CON-443 A model's alias has the name Claude reported
An alias (`sonnet`) SHALL show the full name Claude last reported for it, kept on the PC with the console's model list.
Before any report only its family name SHALL show. The console SHALL never guess a version.

#### Scenario: Learned
- **GIVEN** a thread started with `--model sonnet`
- **WHEN** Claude says it runs `claude-sonnet-5-6`
- **THEN** every place that has only `sonnet` shows `Sonnet 5.6`, also after a restart

#### Scenario: Not reported yet
- **WHEN** a queued thread is on `haiku` and Claude never ran it here
- **THEN** its card says `Haiku`, with no version

### Requirement: CON-444 One button starts and stops a connection
Each connection in Settings › Network SHALL have exactly one icon button that starts and stops it, in place of Use, Stop
and Reset: play when it is off, a turning ring while it connects or retries, and a red stop only while its tunnel runs, as
the console's status says. It SHALL keep one place and the size of the row's other icon buttons, and its tooltip and
accessible name SHALL say what a press does. The play icon SHALL not be mirrored in Persian.

#### Scenario: Reduced motion
- **WHEN** the visitor asks for reduced motion and a connection connects
- **THEN** the ring stands still and `aria-busy` says it is busy

#### Scenario: The program is missing
- **GIVEN** a connection that waits for its program (CON-433, CON-436)
- **THEN** its row has the install button and no play

#### Scenario: Start
- **GIVEN** a connection that is off
- **WHEN** the owner presses play
- **THEN** the button shows connecting, off until the console answers, and becomes a red stop when the check passes

#### Scenario: Cancel
- **WHEN** the owner presses the button while the connection connects or retries
- **THEN** the route is Off, no more tries run, and the button is play again

#### Scenario: Another connection is on
- **GIVEN** connection A is on
- **WHEN** the owner presses play on B
- **THEN** the console switches as CON-370 says, and A shows play

#### Scenario: The start is refused
- **WHEN** the console refuses to start B while A runs
- **THEN** a toast says why, B shows play and A still shows stop

#### Scenario: The route stopped
- **GIVEN** a route that stopped (CON-366, CON-373)
- **THEN** its button is play, its reason stays, and a press starts it again from zero

#### Scenario: The tunnel runs, but no AI answers
- **WHEN** the check says only one AI works, none works, or no traffic passes
- **THEN** the button is stop, the reason stays, and the badge does not say Connected

### Requirement: CON-445 Typing keeps the chat steady
Editing a draft in English or Persian on a phone or computer SHALL preserve the chat position, both when idle and while an answer streams. New answer text follows CON-441.

#### Scenario: Type at the end
- **WHEN** the owner types or deletes a character without changing the box height
- **THEN** the key moves the messages by at most one pixel and the end remains visible

#### Scenario: Change the number of lines
- **WHEN** the box grows or shrinks at the end of the chat
- **THEN** the messages move once by the change in height to keep the end visible

#### Scenario: Edit while reading earlier messages
- **WHEN** the owner has scrolled up and types, adds a line or deletes a line
- **THEN** the message being read stays at the same screen position

### Requirement: CON-446 A limit after the task was done pauses the thread
When a usage limit stops a later turn of a thread whose last task is done, whoever started the turn, the console SHALL keep
it as a new paused task of the thread with the messages the limit swallowed; the done task SHALL stay done. Resume, `continue`,
`setup` and new tasks SHALL treat it like any paused task. A thread that was closed, or whose last task was stopped, cancelled
or failed, SHALL NOT be paused this way.

#### Scenario: The PR watch wakes a done thread
- **GIVEN** the thread "Wall" is done, the owner then asked it for a pull request in its chat, and its account is full until 06:50
- **WHEN** the PR watch tells it twice before 06:50
- **THEN** its card shows the usage limit with 06:50, and the main session hears it once
- **AND** after the reset it goes on once in the same session, with both messages in its prompt

#### Scenario: A restart while it is paused
- **WHEN** the console restarts before the reset
- **THEN** the thread is still paused and goes on once after the reset

#### Scenario: Tasks that wait for it
- **GIVEN** a queued task after "Wall" and "Slow"
- **WHEN** "Wall" was done, then paused, and "Slow" is done
- **THEN** the queued task starts once, without waiting for the pause

#### Scenario: The owner's own message
- **WHEN** the owner writes in a done thread and that turn hits the limit
- **THEN** the thread is paused and answers after the reset

#### Scenario: A background task wakes the engine
- **WHEN** a background task of a done thread ends and the turn it starts hits the limit
- **THEN** the thread is paused, the main session hears it, and it goes on after the reset

#### Scenario: Not paused again
- **GIVEN** a thread the owner or the main session stopped, cancelled or closed
- **WHEN** a later turn in it hits the limit
- **THEN** nothing of it goes on by itself, and the main session is told so

### Requirement: CON-447 The owner keeps the plan end date of each AI account
The edit form of every named Claude and Codex account SHALL have a plan end date and a repeat (none, monthly, yearly), typed by the owner; no date is read from a provider. One button SHALL clear the date, and an account with no date SHALL have no repeat. A wrong value SHALL be refused with nothing changed, a field that is not sent SHALL stay, and a new sign-in SHALL keep both. In Persian the form SHALL show the Solar Hijri date under the field.

#### Scenario: Save, change and clear
- **GIVEN** the account `work`
- **WHEN** the owner saves the date 2027-01-31 with a monthly repeat, and later clears the date
- **THEN** both are kept with the account after the save, and both are empty after the clear

#### Scenario: A wrong value
- **WHEN** a request sends a new display name with a date that does not exist (2027-02-30), is not `YYYY-MM-DD` or has a year outside 2000 to 2099, or with an unknown repeat
- **THEN** it is refused, and the date, the repeat and the display name stay

#### Scenario: A new sign-in
- **GIVEN** `work` has a plan end date and a repeat
- **WHEN** the owner adds `work` again with a new token
- **THEN** the date and the repeat are still there

#### Scenario: The usage refresh while typing
- **GIVEN** the owner is in the date field
- **WHEN** the usage refresh runs
- **THEN** the field keeps the focus and what was typed

### Requirement: CON-448 The account card shows when the plan ends
Each account card SHALL show the plan end date, the whole calendar days left on the device that shows the page, and that the owner entered it, in the page's language, digits and calendar. A date of another year SHALL name its year. A repeat SHALL be counted from the entered date, and a month without that day SHALL use its last day. A date that comes from the repeat SHALL be called the next end by the repeat, never a renewal.

#### Scenario: Days left
- **GIVEN** today is 14 December 2026 and `work` ends on 2027-01-05
- **WHEN** the owner opens AI accounts
- **THEN** the card says 22 days left, and in Persian "پایان پلن: ۱۵ دی · ۲۲ روز مانده · واردشده توسط شما"

#### Scenario: Around midnight
- **GIVEN** a plan that ends tomorrow
- **WHEN** the clock passes midnight
- **THEN** the card goes from one day left to today

#### Scenario: The end of a month
- **GIVEN** the date 31 January with a monthly repeat
- **THEN** the next dates are 28 February (29 in a leap year) and 31 March

#### Scenario: No repeat
- **GIVEN** a date that has passed, with no repeat
- **THEN** the card says the plan ended

#### Scenario: No date
- **GIVEN** an account with no plan end date
- **THEN** the card says quietly that no end date is set

### Requirement: CON-449 A warning before the plan ends
From `plan_warn_days` before the end (default 7) the line SHALL use the warning colour with a warning icon and the words "Ends soon"; an ended plan SHALL use it with "Plan ended". 0 SHALL turn the warning look off and leave the date and the words of an ended plan. AI accounts SHALL have a field for it, a whole number from 0 to 60, kept on the PC.

#### Scenario: The first day of the warning
- **GIVEN** `plan_warn_days` is 7
- **WHEN** eight days are left, and then seven
- **THEN** the card is quiet, and then warns

#### Scenario: Off
- **GIVEN** `plan_warn_days` is 0
- **WHEN** one day is left
- **THEN** the card shows the date and the day left with no warning

### Requirement: CON-450 A button opens the provider's own plan page
The card and the edit form of every named Claude and Codex account with a subscription plan SHALL have a button that opens its provider's plan page in a new tab, with no opener and no referrer. The address SHALL be the provider's setting as it is, with no account name, email or token in it. A short line SHALL say to be signed in on the site with the same account. An account signed in with an API key SHALL have no button.

#### Scenario: The right page
- **GIVEN** the Claude account `work` and the Codex account `side`, signed in with ChatGPT
- **WHEN** the owner opens AI accounts
- **THEN** the button of `work` opens the Claude billing settings and the button of `side` the ChatGPT billing settings, each in a new tab

#### Scenario: An API key
- **GIVEN** the Codex account `key` signed in with an API key
- **THEN** its card and its edit form have no such button

#### Scenario: In the edit form
- **WHEN** the owner edits `work`, and then `side`
- **THEN** the button by the plan end date opens the page of that account's provider

### Requirement: CON-451 The plan page addresses are settings
The addresses SHALL be the settings `plan_page_claude` and `plan_page_codex`, with the providers' billing settings pages as defaults. They SHALL change only on the PC, with `console plan-page`; only an https address with no user name or password in it SHALL be taken. `none` SHALL remove the button of that provider.

#### Scenario: Another address
- **WHEN** the owner runs `console plan-page codex https://chatgpt.com/admin/billing`
- **THEN** the buttons of the Codex accounts open that page, and those of the Claude accounts stay

#### Scenario: A wrong address
- **WHEN** the owner gives an http address, a script address or one with a password
- **THEN** it is refused and the setting stays

#### Scenario: No address
- **WHEN** the owner runs `console plan-page claude none`
- **THEN** no Claude account has the button

### Requirement: CON-88 A session card shows its account
A session card SHALL show, on its last line (CON-175), the account the session itself runs on, with the account's label in
its tooltip; `pc` by its engine's name (CON-302). A session with no account of its own SHALL show none, never the default
account. When the session runs on a local model (an open chat's pick, else its last answer's model), the account SHALL be
"Local", the model chip that model's name and the card's icon a monitor.

#### Scenario: Own account
- **GIVEN** a session that last ran on `work` and another with no account of its own
- **WHEN** the owner opens the Chat tab
- **THEN** the first card's last line reads `work` and the time, and the second has only the time

#### Scenario: Local model
- **GIVEN** a session whose last answer came from the local model `gemma4:latest`, on the account `personal`
- **WHEN** the owner opens the Chat tab
- **THEN** its model chip reads `gemma4` and its account Local, not `personal`

#### Scenario: Local model before the first answer
- **GIVEN** an open chat on `personal` that picks the local model `gemma4:latest` and has no answer yet
- **WHEN** the owner opens the Chat tab
- **THEN** its model chip reads `gemma4`

### Requirement: CON-89 A session card's rows and action
A session card's rows (CON-107) SHALL all start at the page's start side in both languages; the title keeps its own
reading order. Its actions SHALL sit together at the card's bottom end (CON-175), the main one (CON-111) outermost.

#### Scenario: Persian title
- **GIVEN** a session with a Persian title on the English page
- **WHEN** the owner opens the Chat tab
- **THEN** the title and the chips row start at the same left edge, and the actions are at the bottom right

### Requirement: CON-91 Why there is no usage
An account whose usage cannot be read, with no last good numbers (CON-319), SHALL show the reason as visible text under
"No usage data", never only in a tooltip. A failed read SHALL name its cause: no answer, or Claude's HTTP code with its
message.

#### Scenario: An expired token
- **GIVEN** Claude answers 401 "OAuth token has expired" for the account `friend`
- **WHEN** the owner opens the account menu on a phone
- **THEN** the row of `friend` shows "No usage data" and a line with the code 401 and that message

### Requirement: CON-104 A setup picked while answering is kept
An engine, model, effort or permission mode picked for a chat while it answers SHALL be kept, never refused or dropped. The chat's state SHALL show the kept setup at once, and the chat's next message SHALL run with it; the answer running now SHALL NOT be cut.

#### Scenario: Full access while Claude answers
- **GIVEN** a chat whose Claude is answering, in "Ask every time"
- **WHEN** the owner picks Full access for the chat
- **THEN** the picker stays on Full access, no error is shown, and the next message runs Claude with `--permission-mode bypassPermissions`

### Requirement: CON-107 A session card's rows
A session card SHALL show, each on its own row: the title on one line, cut with an ellipsis, its full text in a tooltip;
the last prompt (CON-175); one state word with the chips of the model that really ran, the app and the project; its pull
requests (CON-93); then its account and time. A value not known for that session SHALL be left out, never taken from a
default; with no known model the engine's name SHALL show. The short id SHALL NOT show.

#### Scenario: State order
- **GIVEN** a session that is waiting for an answer and is also archived
- **THEN** its state is "Waiting on you"; the order is waiting, usage limit, outside the allowed folders, working, active elsewhere, archived, and Ready when none is true

#### Scenario: Codex session
- **GIVEN** an archived Codex session that ran `gpt-5` on the Codex account `mofid-team`
- **WHEN** the owner opens the Archived filter
- **THEN** its card shows the state "Archived", the chip `GPT-5` and the app, and `mofid-team` with the time on its last line

#### Scenario: Unknown account
- **GIVEN** a session with no account of its own
- **THEN** its card shows no account, also when there is a default account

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

### Requirement: CON-109 The project is a chip of the session card
A session card's project SHALL be a chip in the chips row (CON-175), never on a row of its own: its icon, then its name, in
the page's direction. At 320 px the chips SHALL wrap inside the row and a long name SHALL be cut; nothing leaves the card.

#### Scenario: Persian
- **GIVEN** a session in the project `ایزی‌کالا`
- **WHEN** the Persian page is 320 px wide
- **THEN** the chip is in the chips row, its icon at the right of its name, and the page does not scroll sideways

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

### Requirement: CON-111 One main action per card; delete only what is archived
A session card SHALL have one main action at its end, after Pin and Threads: Archive, or on an archived card Delete, which
asks first. No card or bar SHALL offer Unarchive or Restore of a session. In select mode, Archive SHALL take the picked
sessions that are not archived and Delete only the picked archived ones. The console SHALL refuse to delete a session that
is not archived, one at a time or many at once, so a stale page never deletes a session that came back to the list.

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

### Requirement: CON-118 A failed plugin says why in one line; its output stays in the log
A failed plugin or program job SHALL give the page only why (`denied`, `network`, `refused`, `http`, `disk`,
`timeout`, `missing`, `failed`) and one short word (folder, program, status or exit code), as one sentence on the card
and in the toast, never commands, output or "see the log" (lines go to the log). An installed tool SHALL be
used when its update fails. Off Windows `npm install -g` SHALL use `~/.local` if npm's global folder is not the user's.
A job over `install_timeout` stops.

#### Scenario: npm's global folder is root's
- **GIVEN** npm's global folder is `/usr/local` (root's) and OpenSpec is not on the PC
- **WHEN** the owner turns OpenSpec on in project x
- **THEN** it installs into `~/.local/bin` and OpenSpec shows on

#### Scenario: No permission
- **GIVEN** a tool whose installer cannot write in `/opt/x`
- **WHEN** the owner turns it on
- **THEN** the card and the toast say "No permission to write in /opt/x.", and the installer's lines are only in the log

#### Scenario: No network for an update
- **GIVEN** OpenSpec is on the PC and the network is down
- **WHEN** the owner turns OpenSpec on in project x
- **THEN** the installed OpenSpec is used and OpenSpec shows on

#### Scenario: The download site refuses
- **GIVEN** `claude update` gets HTTP 403
- **WHEN** the job ends
- **THEN** the toast says Claude Code was not updated, the site refused this computer (HTTP 403), and to turn on or
  change the connection

### Requirement: CON-160 The approved look
The console SHALL use the approved prototype's palette, surfaces, radii, type and density in dark and light, with
readable text and accent. The accent SHALL be Purple by default; Appearance SHALL offer the approved swatches and a custom
colour (CON-187). The brand SHALL be the prototype's C mark and the name. The program SHALL call itself "Console" («کنسول»
in Persian) wherever its name is read; "Dalan" SHALL name only the separate Dalan program, its sites and commands.

#### Scenario: Dark theme
- **WHEN** the console opens in the dark theme with the default accent
- **THEN** its canvas, surfaces, lines, text and accent are the prototype's

#### Scenario: The name in Persian
- **WHEN** the console opens in Persian
- **THEN** the brand says «کنسول», and no text calls this program «دالان»

### Requirement: CON-220 The message box names the project
In a project's main chat (and a new chat of a project) the message box SHALL say "Message to <name> project…", in
Persian «پیام به پروژه‌ی <name>…», with the project's real name isolated in its own direction. A thread SHALL keep
"Message this thread…" and a general chat "Ask Console anything…". No text the owner sees (placeholders, notes, toasts,
tooltips, labels) SHALL say "parent session": it is the project's main chat («گفت‌وگوی اصلی پروژه»).

#### Scenario: The Dalan project
- **WHEN** the owner opens the main chat of the project Dalan
- **THEN** the box says "Message to Dalan project…", in Persian «پیام به پروژه‌ی Dalan…»

#### Scenario: Models
- **WHEN** the owner opens Settings → Models
- **THEN** its first part is "Main chat defaults" and no line says "parent session"

### Requirement: CON-221 Copy only on code
As in the approved prototype, Copy SHALL be only on a code block, inside the code area (CON-30). An answer SHALL have no
Copy button under it (the mouse toolbar and menu of CON-276 stay). The compact line (CON-99) SHALL be plain muted text with the prototype's line database icon,
never a button and never a glyph that looks like one.

#### Scenario: An answer, a code block and a compact
- **GIVEN** a chat with a plain answer, an answer with a code block and a "Chat compacted" line
- **WHEN** the owner opens it on a phone
- **THEN** the only Copy is in the code block's head, and the compact line has its database icon and no button

### Requirement: CON-76 Mixed Persian and English in an answer
Each block of a chat answer (a paragraph, a list, a heading, a table cell) SHALL be right to left when at least a third
of its words, without inline code, are Persian, else left to right. A list SHALL have one direction for all its items
and SHALL start at the number written in the answer. In a right-to-left block each run of English words and each
inline code SHALL be isolated, so it never changes the order of the Persian words around it.

#### Scenario: A Persian list with English starts
- **GIVEN** an answer "3. **Dalan agent** روی ویندوز نصب می‌شود" and "4. `npm test` را اجرا کن" on an iPhone
- **WHEN** the console shows it
- **THEN** the list is right to left, starts at 3, and both numbers are on the right
- **AND** the bold English words start each line on the right side

#### Scenario: English words in a Persian sentence
- **WHEN** a Persian paragraph starts with English words or has `code` in it
- **THEN** the paragraph is right to left and the English words and the code keep their place in the sentence

#### Scenario: An English answer
- **WHEN** a paragraph is mostly English with one Persian word
- **THEN** it is left to right

### Requirement: CON-77 Every text of a turn is shown
Every text block Claude writes in a turn, also between tool calls, SHALL show in the chat in its order: live, after
the page reconnects, and when the session is opened while the turn runs. The console's backlog SHALL drop streaming
pieces before texts and tools. A page that missed a dropped event SHALL reload the transcript.

#### Scenario: A long turn while the phone sleeps
- **GIVEN** a turn with a long text, a tool call and another long text
- **WHEN** a page joins after the turn
- **THEN** the backlog holds both texts and the tool call
- **AND** the pieces of a finished text are gone from the backlog

#### Scenario: Open a running session
- **WHEN** the owner opens a session while its turn runs
- **THEN** the transcript call gives the event the transcript ends at, and the page shows every later event from the backlog

#### Scenario: A message sent during the answer
- **WHEN** the owner sends a message while a text is streaming
- **THEN** the finished text replaces its streaming box in place, above the owner's message

### Requirement: CON-200 A project's chat stays as it is when the owner comes back to it
A tap on a project (the Projects list) whose chat is the one open SHALL show that chat again as it is: its messages,
its live turn, its stream and the text in its box stay, and nothing is read again. When a project's chat gets its id
(a new chat, or one carried to a new id), the page SHALL read the projects' main sessions from the PC again, so a later
tap on the project opens this chat, never an empty new one, and never asks to make it the main session.

#### Scenario: Back from the Projects list
- **GIVEN** the owner in the main session of ArcaneBot, with "draft" typed in the box
- **WHEN** they open the Projects tab and tap ArcaneBot again
- **THEN** the same chat shows with the same messages and "draft" in the box, and its history is not read again

#### Scenario: A new chat of the project
- **GIVEN** a new chat of ArcaneBot that got its id with its first message
- **WHEN** the owner opens the Projects tab and taps ArcaneBot
- **THEN** that chat shows with its message, not an empty new chat

### Requirement: CON-229 English words sit on the middle of a control
In the English page the words of a button, tab, chip and badge SHALL sit on the middle of their box: the capitals of the page font SHALL be centred on the line box within 2% of the font size. The Persian page SHALL keep its own metrics.

#### Scenario: English capitals
- **WHEN** the console is open in English
- **THEN** the middle of a capital letter is within 2% of the font size from the middle of its line box

### Requirement: CON-230 A long name never widens a list
The chat list and the project list SHALL keep one column of the screen's width. A long name SHALL end in an ellipsis, a Latin name in a Persian row SHALL keep its first letters, and no row or button SHALL leave the list or make it scroll sideways.

#### Scenario: A long project name at 320 px
- **GIVEN** a project whose name is 42 letters
- **WHEN** the Projects tab is open at 320 px, in either language
- **THEN** the list does not scroll sideways and every row and its buttons lie inside the list

### Requirement: CON-231 Search and its filters fit
Search SHALL keep room for its icon on both sides; an empty Search box SHALL take the page's direction so a long placeholder ends in an ellipsis; the app filter SHALL show its selected words whole at 320 px; the model chip's label SHALL take the direction of its own words.

#### Scenario: The chat list at 320 px in Persian
- **WHEN** the Chat tab is open at 320 px in Persian
- **THEN** the placeholder never lies under the icon and the app filter shows «همه‌ی برنامه‌ها» whole

### Requirement: CON-233 Terminal tabs are raised and joined to the toolbar
In the Terminal tab each shell SHALL be a raised tab: no frame while it is not shown, a frame on the sides and top while shown,
no bottom edge, and the colour of the row under it so both are one piece. A tab SHALL hold a status dot (filled green while
its stream is open, a ring otherwise), the shell's name and a small ×. The new-shell button SHALL be a square + at the
start of the row, before the tabs.

#### Scenario: Two shells
- **GIVEN** two shells are open
- **WHEN** the owner opens the Terminal tab
- **THEN** the shown tab touches the folder row below it and has its colour, the other has no frame
- **AND** the shown tab's dot is filled, the + is a square before the first tab, in both directions

### Requirement: CON-234 The toolbar shows the shells' folder
The row under the tabs SHALL show a folder icon and the folder the shells start in (`~`), then rename, search, copy and clear
as icon buttons on one centre line. The shell's own name SHALL be shown in its tab only.

#### Scenario: Rename
- **WHEN** the owner renames the shell to Build
- **THEN** the tab says Build and the folder row still says `~`

### Requirement: CON-235 Phone keys are an even grid
On a touch screen the key bar SHALL be twelve keys in a grid of six equal columns and two rows: Esc, Tab, Shift, Ctrl, ↑, ↓ on
the first row; Enter, ^C, Paste, Photo, ←, → on the second. Every key SHALL have the same width.

#### Scenario: A phone
- **WHEN** the owner opens the Terminal tab on a 390 px touch screen
- **THEN** ↑ and ↓ share the first row, ← and → the second, and all keys are as wide as Esc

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

### Requirement: CON-460 The Codex read keeps the free resets
`GET /api/codex-usage` SHALL give `resets` for an account Codex says has free resets: the `count` Codex gives, the earliest known expiry `expires_at`, and `redeem` when the installed Codex can use one. A count that is 0, missing or no number, stale numbers, or a passed expiry SHALL give no `resets`. A missing or failed part SHALL leave the quota as it is. Codex's own id of a reset SHALL never leave the console.

#### Scenario: Two resets
- **GIVEN** an account with 2 free resets that expire at two times
- **WHEN** the page asks for the Codex quotas
- **THEN** its `resets` has count 2 and the earlier time

#### Scenario: Only the count
- **GIVEN** Codex gives a count and no details, or the details cannot be read
- **THEN** `resets` has the count and no expiry, and the quota shows as before

#### Scenario: None or unknown
- **GIVEN** a count of 0, or an answer without the field or with a value that is no number
- **THEN** there is no `resets`, no second question to Codex, and the quota shows as before

### Requirement: CON-461 The Codex card shows its free resets
The card of a Codex account with free resets SHALL have one line with the count and the expiry, in the page's language, digits and calendar and the device's time, with the date when it is not today. With several resets it SHALL say that one of them lasts until then. Without a known expiry only the count SHALL show, and with none or unknown no line.

#### Scenario: Today
- **GIVEN** one free reset that expires today at 11:29
- **THEN** the Persian card says "۱ بازنشانی رایگان · تا ۱۱:۲۹" and the English one "1 free reset · until 11:29"

#### Scenario: Another day
- **GIVEN** two free resets, the first until 2 January 2027, and today is 25 December 2026
- **THEN** the card says "2 free resets · one until 2 January 2027 11:29"

#### Scenario: Unknown
- **GIVEN** an account whose answer has no free resets
- **THEN** its card is the same as before

### Requirement: CON-462 A notice before a free reset expires
From `codex_reset_notice` hours before the expiry (default 24, 0 to 720, a field in AI accounts; 0 is off) the open console SHALL show a notice with the account, the count and the expiry. It SHALL stay until the owner closes it, and SHALL then not come back for that reset, on any device or after a restart. The console SHALL read the quota for it at most every `codex_reset_check` seconds.

#### Scenario: Before the time
- **GIVEN** a reset that expires in 30 hours
- **THEN** there is no notice, and there is one once fewer than 24 hours are left

#### Scenario: Closed
- **WHEN** the owner closes the notice on the phone and opens the console on another device
- **THEN** it does not show there, and a later reset gets its own notice

#### Scenario: Off
- **GIVEN** `codex_reset_notice` is 0
- **THEN** there is no notice, and nothing is read for it

### Requirement: CON-463 The owner uses a free reset
When `resets.redeem` is true the card SHALL have a button that uses one free reset, after a question that names the account, the percent used now and that it cannot be undone. Only the signed-in page's confirmed request SHALL use one; no timer, thread, main session or marker. One press SHALL be one `idempotencyKey`, kept while the end is not known. The page SHALL say how it ended, never a success Codex did not confirm, and SHALL read the usage again.

#### Scenario: Used
- **WHEN** the owner presses the button and confirms
- **THEN** Codex gets one consume with one key, a toast says the limits were reset, and the card shows the new numbers

#### Scenario: Cancelled
- **WHEN** the owner presses the button and then Cancel
- **THEN** nothing is sent

#### Scenario: No answer
- **GIVEN** Codex did not answer the consume in time
- **THEN** the page says that the end is not known, and the next press sends the same key

#### Scenario: Nothing used
- **WHEN** Codex answers `nothingToReset` or `noCredit`
- **THEN** the page says so in plain words, and a later press gets a new key

#### Scenario: An older Codex
- **GIVEN** an installed Codex whose schema has no such method
- **THEN** the card shows the count with no button, and a request is refused without calling Codex

#### Scenario: A thread tries
- **WHEN** a main session or a thread writes a marker for it, or a request has no `confirm`, no csrf token or, behind Dalan, not the agent's proof (CON-85)
- **THEN** no reset is used

#### Scenario: Twice at once
- **WHEN** a second request for the account comes while the first one runs
- **THEN** it is refused, and the button is off until the first one ends and the usage was read

#### Scenario: A restart
- **GIVEN** an attempt with an unknown end
- **WHEN** the console restarts and the owner presses again
- **THEN** the same key is sent

### Requirement: CON-464 A button opens Claude's own usage page
The card of a Claude account with a subscription plan SHALL have a button, in one row with the plan page's (CON-450), that opens the setting `usage_page_claude` (default `https://claude.ai/settings/usage`) in a new tab. In the installed console the row SHALL have CON-477's button in its place. The address SHALL change only on the PC, with `console usage-page claude`, under the rules of CON-451. The console SHALL never read, show or use a reset offer of Claude.

#### Scenario: Open it
- **GIVEN** the console in a browser tab
- **WHEN** the owner presses the button of the Claude account `work`
- **THEN** Claude's usage settings open in a new tab, and the console stays where it was

#### Scenario: On a phone
- **WHEN** the two buttons do not fit one line
- **THEN** the second one goes under the first, whole and inside the card

#### Scenario: No address
- **WHEN** the owner runs `console usage-page claude none`
- **THEN** no card has the button

#### Scenario: Other accounts
- **GIVEN** a Codex account, and a Claude account signed in with an API key
- **THEN** neither has the button

### Requirement: CON-465 A message waits for its files
A message sent while one of its files is not up yet SHALL wait in the box, read-only, with a line that says it goes by itself
and Cancel, and SHALL go once, with all its files, when the last one is up. It SHALL never go without a file the owner
attached and did not remove. A file the console says is gone SHALL go up again from the page, and the message after it.

#### Scenario: Send during the upload
- **GIVEN** a photo that is still going up
- **WHEN** the owner writes "look" and sends
- **THEN** nothing goes yet, the send button waits, and when the photo is up one message goes with "look" and the photo

#### Scenario: Cancel
- **WHEN** the owner presses Cancel on the line
- **THEN** the text can be edited, the photo goes on uploading, and nothing is sent until the next Send

#### Scenario: Refused while it waits
- **WHEN** the console refuses one of the files
- **THEN** the wait ends, nothing is sent, and the text and every file stay in the box

#### Scenario: Another chat
- **WHEN** the owner opens another chat before the files are up
- **THEN** nothing is sent there, and back in the first chat the message goes once if the box is unchanged

#### Scenario: The console restarted after the upload
- **GIVEN** a photo that was up, and a console that no longer has it
- **WHEN** the owner sends
- **THEN** the page sends the photo up again and then the message with it

### Requirement: CON-466 An expired sign-in keeps the files in the box
While files are in the message box, the page SHALL NOT reload by itself for a new build, and an expired sign-in SHALL NOT lose them: they go along to the login and back (CON-475). In a browser that cannot keep them the page SHALL stay, say that the owner must sign in, with a button that opens the sign-in in a new tab, and go on by itself after it, with the new csrf token.

#### Scenario: Signed out during an upload
- **GIVEN** a photo that is going up, in a browser with no storage for files
- **WHEN** the passkey session ends
- **THEN** the page is not reloaded, the tile stays, and the line says "Sign in again to go on" with a button
- **AND** after the owner signed in and came back, the photo goes up

#### Scenario: A new csrf token
- **WHEN** an upload is answered 403 because the token has changed
- **THEN** the page reads the new token and sends the piece again

### Requirement: CON-467 Every request needs the passkey's time
With `auth dalan` the console SHALL answer a request only when it carries `X-Dalan-Auth-Time` (SITE-37) with a whole number above 0; otherwise 401. This SHALL hold for the page, its files, the API, streams and uploads, also with a good cookie and while the last answer of the public address (CON-26) still counts. The only exception is the AI Gateway's own port, for the calls of its API and nothing else (CON-544).

#### Scenario: The passkey is turned off
- **GIVEN** an open console with a good cookie
- **WHEN** the owner runs `dalan passkey off mypc` and the page sends its next request
- **THEN** it gets 401

#### Scenario: The owner with the passkey
- **WHEN** the owner opens the console, reads a stream, saves a setting and uploads a file
- **THEN** each request is answered

### Requirement: CON-468 The console's half of the contract
`console prepare --url <address> --folder <folder> --json` SHALL do the console's half of `dalan console setup` and print JSON. `console start --tunnel` SHALL read the first line of contract 1 from stdin (`docs/CONSOLE-CONTRACT.md`), serve, and print `ready`; it SHALL answer a request only with that line's proof and for that line's host (CON-85, CON-467). When stdin closes it SHALL print `stopped`, free the port and exit with 0.

#### Scenario: Prepare
- **WHEN** `console prepare --url https://mypc.dalans.ir --folder . --json` runs
- **THEN** it prints one JSON object with `v` 1 and the console's port, and the console is on, with `auth dalan` and that address

#### Scenario: May dalan update now
- **WHEN** `dalan` asks, and an update must wait (CON-67)
- **THEN** the console prints the event `busy` with `true`

#### Scenario: dalan is killed
- **WHEN** `dalan run` dies by SIGKILL
- **THEN** the console ends and its port is free within 10 seconds

#### Scenario: The proof stays inside
- **WHEN** the console runs
- **THEN** the proof is in no output, file, command line or environment of it or of a program it starts

#### Scenario: A bad first line
- **WHEN** the first line is not JSON, has another `v`, no `host` or a proof that is not 256 bits, or stdin is closed
- **THEN** the exit code is 2, the port is never taken, and the line is not in the output

#### Scenario: Something is missing on a request
- **WHEN** a request comes to the port with no proof or a wrong one, no `X-Dalan-Auth-Time`, or another forwarded host
- **THEN** it gets 401

#### Scenario: A program below the console
- **WHEN** the console starts a shell or an assistant
- **THEN** that program has neither the contract's stdin nor its stdout

### Requirement: CON-469 The port first
The console SHALL take its port before it removes any file of an earlier run; a console that cannot take the port SHALL change nothing. Run by `dalan`, it SHALL wait up to `port_wait` seconds for a port that is in use.

#### Scenario: A second console
- **GIVEN** a running console with files in `runtime/`
- **WHEN** a second one starts on the same folder and port
- **THEN** it says that it cannot listen, ends with exit code 2, and the files are still there

### Requirement: CON-470 A program of its own
`src/Console` SHALL build the program `console` for six systems (`.github/systems.json`). It SHALL know no other program but by the contract (CON-468), and SHALL keep contract v1 with `dalan`. It SHALL keep the data folders, the `DALAN_CONSOLE_*` variables, the browser's keys and the store of the console that was inside `dalan`, so its users keep their data.

#### Scenario: Both tests
- **WHEN** the contract test and all of `tests/console` run with the built file
- **THEN** they pass

### Requirement: CON-471 The local login
Without a gateway the console SHALL let in only a browser on the same computer (`auth local`, its default while no provider and no gateway secret are set). `console open` SHALL turn the console on and give a link that works once, for `open_ttl` seconds (60), and then the cookie. A request that is not plainly from this computer SHALL get 401. One provider SHALL be on at a time.

#### Scenario: Log in without Dalan
- **WHEN** a new user runs `console start` and `console open`
- **THEN** the link, signed and on 127.0.0.1, opens the page; opened again, after 60 seconds or after a restart of the console it gets 401

#### Scenario: A tunnel to the port
- **WHEN** a request with a valid cookie or a new link has an `X-Forwarded-*`, `Forwarded`, `Via` or `X-Dalan-*` header, whatever its value
- **THEN** it gets 401 and no cookie

#### Scenario: Another name or another page
- **WHEN** the `Host` is not `localhost` or `127.0.0.1` (with any port), the peer is not loopback, or `Sec-Fetch-Site` says the request is of another page
- **THEN** it gets 401

#### Scenario: The console moves behind Dalan
- **WHEN** `console prepare --url https://mypc.example …` runs after a local login
- **THEN** the old cookie and a new link open nothing, and `console open` ends with 1 and names the address

### Requirement: CON-472 The console's own launcher
`console start` SHALL run the version that `current` names in `<local app data>/dalan/console-versions`, first copying itself there. It SHALL hold the console's stdin, so the console ends when the launcher ends in any way. Alone it SHALL start the console again after an error exit (1 s, doubling to 30 s), not after exit code 2. With `--tunnel` it SHALL pass the lines of the contract on and end with the console's exit code.

#### Scenario: An update
- **WHEN** the console ends with 75 and a version waits in `pending`
- **THEN** the launcher switches to it, with the same first line, and keeps it when it serves within 60 seconds

#### Scenario: A bad update
- **WHEN** the console installs 99.0.0 and that version does not serve in that time or ends at once
- **THEN** the version before runs again with the same first line, and 99.0.0 is in `blocked`

#### Scenario: The launcher is killed
- **WHEN** the launcher gets SIGKILL
- **THEN** no console is left and the port is free within 10 seconds

### Requirement: CON-473 The console's own update
The program `console` SHALL take its updates from the releases of `github.com/bezzad/console`: `manifest.json` and `manifest.sig` of the latest one, then this system's file from the release of that version. It SHALL install only a newer `x.y.z` that one of its public keys signed, with its own `contract` number and the manifest's SHA-256. It SHALL ask with no token and no name. A pre-release SHALL never reach it.

#### Scenario: A changed file
- **WHEN** the file in the release is not the one of the signed manifest
- **THEN** it is deleted, nothing waits for the launcher, and the page's button says why

#### Scenario: A version that did not start here
- **WHEN** the newest release is the version in `blocked`
- **THEN** it is not downloaded again; a newer one is

#### Scenario: The spare key
- **WHEN** the release is signed with the second key of the program
- **THEN** it is installed like one signed with the first

#### Scenario: A key the program does not know
- **WHEN** the manifest is signed with another key
- **THEN** nothing is downloaded and the page's button says why

### Requirement: CON-474 The end of the sign-in leads to the login
When the sign-in is over the console's page SHALL go to the passkey page of its own address by itself, once, and come back to the same view after it, whatever it was doing. Only the gate's redirect to that page SHALL count as the end; no answer, a 5xx, an offline computer or a refusal by the console itself SHALL never lead there. The way back SHALL be a path of the same address. A hidden page SHALL wait until it is seen.

#### Scenario: An open chat
- **GIVEN** an open chat on a phone, with nobody pressing anything
- **WHEN** the passkey session ends
- **THEN** the page goes to `/.dalan/passkey`, and after the passkey the same chat is open

#### Scenario: Back from the background
- **WHEN** the session ended while the app was in the background, and the owner opens it again
- **THEN** it goes to the passkey page at once

#### Scenario: A Settings page
- **WHEN** the session ends while Settings, General is open
- **THEN** after the passkey Settings, General is open

#### Scenario: A slow line
- **WHEN** the passkey page needs longer to come than the page's own checks are apart
- **THEN** no check cancels it

#### Scenario: No connection
- **WHEN** the network is gone, or every call gets 502
- **THEN** the page stays, and goes on when the connection is back

#### Scenario: The owner cancels the passkey
- **WHEN** the passkey is cancelled
- **THEN** the passkey page stays, with no loop

### Requirement: CON-475 The box survives the login
When the page goes to the login (CON-474) it SHALL keep the open chat, the typed text, the reply line, the files and a message that is on its way or held (CON-465), and give them back after it. A message on its way SHALL be taken once: it goes again with the same id, and not when the chat already shows it. What was kept SHALL be removed as the page comes back, by Sign out, and after 24 hours. After Sign out, another tab that is still open SHALL keep nothing.

#### Scenario: Typed text
- **WHEN** the session ends while a text is in the box
- **THEN** after the passkey the text is in the box of the same chat, and nothing was sent

#### Scenario: A message at that moment
- **WHEN** the owner sends a message or a command and the gate refuses it
- **THEN** after the passkey the console gets it once, and the box is empty

#### Scenario: The console already had it
- **GIVEN** a message the console took, whose ack never came
- **WHEN** the session ends and the owner logs in
- **THEN** the message is not sent again, and the box is empty

#### Scenario: Files
- **WHEN** the session ends with a photo in the box, up or still going up
- **THEN** after the passkey the photo is in the box, goes up if it was not up, and goes with the message

#### Scenario: Sign out in another tab
- **GIVEN** two open tabs, one with a text and a photo in its box
- **WHEN** the owner signs out in the other tab
- **THEN** the browser keeps neither the text nor the photo

### Requirement: CON-476 The console's own cookie never asks for a passkey
When only the console's own cookie is over (`cookie_ttl`), the page SHALL renew it and go on without loading again. On `localhost`, with no Dalan in front (CON-471), the page SHALL load itself again and never go to a passkey page.

#### Scenario: Only the console's cookie is over
- **GIVEN** a passkey session that is still good
- **WHEN** the owner sends a message and the console answers 401
- **THEN** the page is not loaded again, and the message is taken once

#### Scenario: With no Dalan
- **GIVEN** a console opened with `console open`
- **WHEN** its cookie is over
- **THEN** the page loads again and shows how to log in

### Requirement: CON-477 The installed console copies the address of Claude's usage page
In the console installed as an app the button of CON-464 SHALL be "Copy link": it copies the address in `usage_page_claude` as it is and SHALL never open the page. A note beside it SHALL say where to open the address: Safari on an iPhone or iPad, the browser elsewhere. When the copy fails, the address SHALL show in the card, left to right, for the owner to copy.

#### Scenario: On an iPhone
- **GIVEN** the console opened from an iPhone's home screen
- **WHEN** the owner presses "Copy link" of the Claude account `work`
- **THEN** `https://claude.ai/settings/usage` is in the clipboard, a toast says it was copied, and no page opens
- **AND** the note says "Open it in Safari"

#### Scenario: Installed on another system
- **GIVEN** the console installed on an Android phone or a computer
- **THEN** the button is the same and the note says "Open it in your browser"

#### Scenario: The clipboard refuses
- **WHEN** the browser does not let the page copy
- **THEN** an error toast says it was not copied, and the card shows the whole address, selected

#### Scenario: A browser tab
- **GIVEN** the console in a browser tab, on a phone or a computer
- **THEN** the card has the button of CON-464 and no "Copy link"

### Requirement: CON-483 Browse and export the activity log
Console settings SHALL show the Activity log row without fetching or showing any log entries. The Activity log page SHALL open on the newest entries and update while visible. Older entries SHALL load on scroll through bounded cursor pages. New entries SHALL preserve the reader's place when they scroll into history. The page SHALL provide the existing scrubbed export.

#### Scenario: Open and read on a phone
- **WHEN** the owner opens Activity log from Console settings
- **THEN** the page shows the latest entries first and wraps long lines at 320 px in either direction and theme
- **AND** scrolling loads older entries to the start, while new entries arrive without moving the reader
- **AND** leaving or hiding the page stops its live reads until it is visible again

#### Scenario: Read a growing log
- **WHEN** the owner reads the latest bounded page, then reads older entries and checks for new ones
- **THEN** each cursor yields its own ordered entries without gaps or duplicates and the oldest page has no previous cursor
- **AND** the existing tail API and export remain scrubbed

### Requirement: CON-484 Clear the activity log with an audit entry
A same-origin, CSRF-protected POST by the signed-in owner SHALL clear the activity log after the page's destructive confirmation. Clearing SHALL atomically replace the sealed log with one entry naming the owner and time, with mode 0600 where supported. Appends SHALL be ordered before or after the replacement. The audit CLI SHALL read the result.

#### Scenario: Confirm or cancel
- **WHEN** the owner presses Clear logs on the Activity log page
- **THEN** the console dialog asks for confirmation
- **AND** Cancel keeps the entries while confirmation clears the visible history

#### Scenario: Clear access and persistence
- **WHEN** a signed-in owner sends a same-origin POST with valid CSRF
- **THEN** older cursors cannot read deleted entries and the CLI reads the sealed clear entry with the actor and time
- **AND** a missing session, cross-origin request, or missing CSRF cannot clear the log

### Requirement: CON-478 A task is done only on its real end
A thread's task SHALL be done only when its last reply holds `[[console:done]]` on a line of its own and nothing known of it is open: no open checklist step, no open pull request the task made, no failed or running check of it or run of its merge commit (CON-481), no background task of its session. A pull request closed on purpose, one of an older task or a link only mentioned SHALL NOT block it. Each thread SHALL be told this in its task, and the line SHALL not show in the chat.

#### Scenario: The real case
- **GIVEN** `A` works and `B` waits for `A`
- **WHEN** `A` ends a turn that says done while its pull request is open and its checks run
- **THEN** `A` is not done and `B` does not start
- **AND** after the merge, a release run that fails and then passes, and `A` says done, `B` starts

#### Scenario: A study
- **WHEN** a thread with no pull request answers and says done
- **THEN** its task is done at once

#### Scenario: Closed on purpose
- **WHEN** a thread closes its pull request without a merge and says done
- **THEN** its task is done

#### Scenario: gh cannot answer
- **WHEN** a thread with a pull request says done and `gh` is missing or fails
- **THEN** the thread waits; it is never done on an unknown state

### Requirement: CON-479 A thread that waits for work outside
A turn that ends with `[[console:waiting]] <for what>`, with running checks or runs of the task's own pull request, or with a live background task SHALL put the thread in the state "Waiting", shown with its reason and never as done. It SHALL NOT satisfy `after`, SHALL free both global and account places at once, and SHALL survive a restart. Every control SHALL work on it. After `thread_wait_max` seconds the main session SHALL hear once that it still waits.

#### Scenario: Waiting for CI
- **WHEN** a thread's turn ends with `[[console:waiting]] the CI of PR 7`
- **THEN** its card, the threads panel, its header, the queue and the report to the main session say "Waiting" with those words, its place is free, and a task after it does not start

#### Scenario: A restart
- **GIVEN** a thread that waits for its pull request
- **WHEN** the console restarts and the checks then pass
- **THEN** the thread is still waiting, is told, and goes on in the same session

#### Scenario: Too long
- **WHEN** nothing changed for `thread_wait_max` seconds
- **THEN** the main session hears once that the thread still waits and for what, and its paths are free for other tasks

#### Scenario: Another task uses the same account
- **GIVEN** A runs on the only mid-band account and B is queued
- **WHEN** only CI, a merge, a server build or a release remains
- **THEN** the worker instructions tell A to end its turn with the waiting line without a long watch, sleep or polling loop
- **AND** B starts on that account as soon as A waits

#### Scenario: A notice needs a place
- **WHEN** a PR notice wakes A while B holds the last global or account place
- **THEN** A queues as a resume (CON-406) with its notices saved across restarts
- **AND** when room returns A continues once in its session before new work of equal effective priority
- **AND** a full account follows the usual quota and pin rules

### Requirement: CON-480 An unclear end is asked once
A turn that ends with neither line, or says done while something is still open that nothing will end by itself, SHALL NOT end the task: the console SHALL ask the thread once, in one short message, for its real state (never with `route_nudges` 0). If it is still unclear the thread SHALL be "Needs a look", and the main session SHALL hear why, once. It SHALL hold no place, satisfy no `after`, and go on by `continue` or a message.

#### Scenario: A worker that never says done
- **WHEN** a thread ends its turn with no line, is asked, and ends again with no line
- **THEN** its state is "Needs a look", it was asked once, and nothing more is sent to it

#### Scenario: Done with an open pull request
- **WHEN** a thread says done while its pull request has only green checks and is not merged
- **THEN** it is asked once, with the number of the pull request

### Requirement: CON-481 A thread's own pull request is followed to the end
The console SHALL keep watching a pull request its thread's running task made after its merge: the GitHub Actions runs of the merge commit, read with `gh` every `pr_watch_interval` seconds, whatever their names, without scheduled ones; the newest run of each workflow counts. The waiting thread SHALL be woken once for each change: checks passed or failed, merged, closed, a run failed, every run passed. A failed run SHALL also be reported to the main session as a problem.

#### Scenario: The release fails after the merge
- **GIVEN** a merged pull request of a waiting thread
- **WHEN** a run of its merge commit fails
- **THEN** the thread is told the run's name and link, the main session hears of the problem, and the thread is not done

#### Scenario: A later attempt passes
- **WHEN** that run is started again and passes
- **THEN** the thread is told that every run passed, and may say done

### Requirement: CON-482 One report per real change
The main session SHALL hear once that a thread waits for the same thing, and once that it is done. A pull request notice that comes after its thread's task was done, cancelled, or stopped by hand SHALL NOT start a turn or a report. A notice that comes while the thread works SHALL wait until its turn is judged.

#### Scenario: An old notice
- **GIVEN** a done thread that mentioned pull request 7 in its task
- **WHEN** the checks of pull request 7 change
- **THEN** the thread stays done, gets no message, and the main session hears nothing

### Requirement: CON-485 A wait the console cannot see
A thread that waits for something no pull request, run or background task of its own shows SHALL be woken every
`thread_wait_check` seconds (0: never) with one short message that asks it to look once. Such a look SHALL need a place
like any wake-up (CON-479) and SHALL NOT start the wait again: after `thread_wait_max` the main session hears it once and
the looks end.

#### Scenario: A site build
- **GIVEN** a thread whose turn ended with `[[console:waiting]] the site build` and whose runs all passed
- **WHEN** `thread_wait_check` seconds passed
- **THEN** it is asked once to look, and when it still waits, again after the same time, with no new report to the main session

#### Scenario: Never for ever
- **WHEN** it still waits after `thread_wait_max` seconds
- **THEN** the main session hears it once and the thread is not woken for a look any more

### Requirement: CON-486 A woken thread that waits for a place is ready
A thread that was woken and waits for a place SHALL show as ready, on its card and in the queue the main session gets,
apart from the running ones, those that wait for work outside (with for what) and the queued ones.

#### Scenario: Four states
- **GIVEN** B runs on the only place, A was woken by its CI and C is new
- **THEN** the queue says running B, ready A and queued C

#### Scenario: Its files
- **GIVEN** a ready thread that changes `web/` and a more urgent new task on `web/a.css`
- **THEN** the new task waits for it, for at most `thread_wait_max` seconds (CON-408)

### Requirement: CON-487 The program carries its list of changes
A build SHALL embed the list of the console's changes as `static/changelog.json`, newest first: for each change its day, its
title, a fix mark, and the console's version when it is known (never a made-up one). The changes before this repository SHALL
come from `docs/OLD-CHANGES.md`, and each later one from the git history of `main`, one for each version, with no person
writing it. A title SHALL NOT name the owner's account or the AI helper. A build from a history that is not whole SHALL fail.

#### Scenario: A new release
- **WHEN** a commit that changes the program is merged to `main`
- **THEN** its release holds that change as the first one of the list, with its own version

#### Scenario: A change with no version
- **GIVEN** an old change that no version is known for
- **THEN** the list shows it with its day only

### Requirement: CON-488 The Changes page of Settings
Settings SHALL have a row "Changes" that opens a page of the list of CON-487: for each change its title (English, left to
right in both languages), its day in the page's calendar and digits, its version when it has one, and a "Fix" mark. The page
SHALL show 30 changes and a button for the next ones, fit a screen 320px wide in Persian and English, light and dark, and
ask no other host.

#### Scenario: A long list
- **GIVEN** 70 changes
- **WHEN** the owner opens Settings, then Changes
- **THEN** the 30 newest show, and the button adds the next 30, then the last 10

### Requirement: CON-489 A folder is picked by taps in New project
Add local folder SHALL open a picker that starts in the home folder and enters a folder by a tap. "Choose this folder"
SHALL put the path in a folder row and, only when Project name is empty, the folder's name there; Cancel SHALL change
nothing. A path SHALL still be typed by hand. The picker SHALL NOT make folders.

#### Scenario: Picked by taps
- **WHEN** the owner taps into two folders and presses Choose this folder with an empty name
- **THEN** a folder row holds that path and Project name holds the folder's name

#### Scenario: A typed name stays
- **WHEN** Project name already has text and a folder is chosen
- **THEN** the name does not change

#### Scenario: A row opens the picker again
- **WHEN** the owner presses a row's folder button
- **THEN** the picker starts at its path, or at home when the console cannot list that path

### Requirement: CON-491 The folder picker says where it is and what it shows
The picker SHALL show the current path, a button to the folder above, buttons to the home folder and each root (on
Windows each drive), and a box that narrows this level by name. A Git repository SHALL be marked by an icon and a word.
It SHALL say when it loads, when a folder is empty, not allowed, without permission or gone, when the connection is
lost, and when the list was cut.

#### Scenario: Connection lost
- **WHEN** the list cannot be fetched
- **THEN** the picker says the connection is lost and offers Try again

#### Scenario: A repository
- **WHEN** a folder is a Git repository
- **THEN** its row has an icon and the word Git

### Requirement: CON-490 The console lists folder names only, under the folder policy
`GET /api/folders` SHALL answer only behind the lock of every API call, with folder names only, never a file's name or
content. It SHALL resolve symlinks and `..`, then neither list nor open the console's data folder or a folder of a deny
rule. A root or a whole drive SHALL NOT be a choice (CON-17).

#### Scenario: Through a symlink
- **WHEN** a symlink points into the console's data folder
- **THEN** it is not listed, and asking for it lists nothing

#### Scenario: Without the lock
- **WHEN** a request has no proof or no passkey time
- **THEN** it is refused and no folder name leaves the computer

#### Scenario: Hidden, unreadable and too many
- **WHEN** a level has a hidden folder, a folder that cannot be read, and more folders than `folder_list_max` (500)
- **THEN** the hidden one is not listed, the unreadable one does not break the list, and the answer says it was cut

### Requirement: CON-492 A message sent again after "not sent" is the same message
After "not sent" (CON-113) nothing SHALL go by itself any more. The same text and files sent again in that chat SHALL keep
the message's id. An ack that comes late SHALL free the box, unless the owner changed the text, and take the toast away.
A changed text or changed files SHALL go as a new message that withdraws the earlier one: the console SHALL refuse the
earlier id if it arrives later, and SHALL keep it when it had already arrived. A reply's quote SHALL come back with the text.

#### Scenario: It had arrived, only its ack was lost
- **GIVEN** a message the console took, with both acks lost and a "not sent" toast
- **WHEN** the owner presses send again
- **THEN** the AI gets it once, the chat shows it once and the box is cleared

#### Scenario: The ack comes late
- **GIVEN** the same message, and the line comes back before the owner presses send
- **THEN** the chat shows the message once, the box is cleared and the toast goes

#### Scenario: Changed, and the first one never arrived
- **GIVEN** "fix it" with a "not sent" toast that never reached the console
- **WHEN** the owner changes it to "fix it today" and sends it
- **THEN** the AI gets only "fix it today", also when the first one arrives late

#### Scenario: Changed, and the first one had arrived
- **GIVEN** "fix it" that the console took, with its acks lost
- **WHEN** the owner changes it to "fix it today" and sends it
- **THEN** the AI gets both, each once, and the chat shows both

#### Scenario: The same text twice on purpose
- **WHEN** the owner sends "go on", it is taken, and the owner sends "go on" again
- **THEN** the AI gets two messages

### Requirement: CON-493 A new chat stays one chat over a dropped line
The page SHALL give each new chat a random name and send it with every connection until the chat has its session id. A
connection of the same user with the name of an open chat SHALL join that chat, never start a second one.

#### Scenario: The line drops on the first message
- **GIVEN** the first message of a new chat, taken, and the line drops before its ack
- **WHEN** the page connects again and sends the message again
- **THEN** it is in the same chat, the AI got it once and the chat shows it once

#### Scenario: Another new chat
- **WHEN** the owner starts another new chat in the same project
- **THEN** it has another name and is a chat of its own

### Requirement: CON-496 Install and update take the route
Every step of an install or update job (a program of CON-282 and CON-284, a plugin, a project's tool), and every child
process of a step, SHALL get the same proxy variables as Claude and Codex (CON-372) when a connection is on. With none
on, the console SHALL add none. The `network_direct` hosts SHALL stay direct.

#### Scenario: Update with a connection on
- **GIVEN** a connection is on and the download site refuses this computer
- **WHEN** the owner presses Update on Claude Code or Codex
- **THEN** the version check and the download go through the connection

#### Scenario: Update with no connection
- **GIVEN** no connection is on
- **WHEN** the owner presses Update
- **THEN** it goes out as before

### Requirement: CON-494 A refresh names the accounts it could not read
The toast of a refresh that could not read some accounts SHALL name each of them, only accounts the page shows: `pc`
(CON-302) only while a chat or the default runs on it. With no network for any of them the toast SHALL say that instead. A
card with old numbers SHALL say that they could not be read now, with a short safe reason when one is known (CON-91), never a
token or a provider's own text.

#### Scenario: One of two accounts fails, the hidden sign-in too
- **GIVEN** the accounts "Friend" and "Work", "Work" the default, and the hidden `pc`
- **WHEN** a refresh cannot read "Friend" and `pc`
- **THEN** the toast names "Friend" only, and its card says it could not be read now and that the sign-in expired or was refused

### Requirement: CON-495 The read time moves only after a whole read
The time of an account's numbers (CON-319) SHALL change only when the console itself read that account and got every window
that the last read had and that has not reset since. A half answer, a read that did not end in time and a failed read SHALL
keep the old numbers and their time, marked stale. A limit event of a chat MAY change the number of its window, and SHALL
NOT change the time or remove the stale mark.

#### Scenario: A half answer
- **GIVEN** an account read with both windows
- **WHEN** a later read gives only the 5-hour window
- **THEN** the console gives the old numbers and their time with `stale`

#### Scenario: A chat's limit event
- **GIVEN** an account read with both windows
- **WHEN** a chat on it reports its 7-day window
- **THEN** that number changes and the time stays

### Requirement: CON-497 A suspended account gets no new work
The owner SHALL be able to suspend and resume a named account of either engine; it keeps its sign-in, also over a restart.
A suspended account SHALL NOT be picked for a chat, a thread or a move, be made the default, or have its usage read; a
turn that runs on it SHALL end as usual. Suspending the default SHALL move the default to another account when there is
one.

#### Scenario: The default is suspended
- **GIVEN** the default account "Work" and another account "Friend"
- **WHEN** the owner suspends "Work"
- **THEN** "Friend" is the default, the usage of "Work" is not read and no request can pick it

### Requirement: CON-498 A chat on a suspended account asks for another
A message of a chat on a suspended account SHALL NOT go to the AI: it is refused with the account's name and what to do
(another account, or Resume). When every named account is suspended the refusal SHALL say so, and the machine's own
sign-in `pc` SHALL NOT take the work unless it is the default.

#### Scenario: The next message
- **GIVEN** a chat on an account that was suspended meanwhile
- **WHEN** the owner sends a message
- **THEN** the message is refused and the text stays; after picking another account it goes

### Requirement: CON-499 The page shows a suspended account
The account card and the account sheet SHALL say "Suspended" in words, and the account SHALL NOT be pickable there until
it is resumed. The card SHALL have Suspend or Resume. A message typed for a suspended account SHALL ask in the page's own
box.

#### Scenario: Suspend and resume on the card
- **GIVEN** Settings › AI accounts
- **WHEN** the owner presses Suspend on a card
- **THEN** the card says "Suspended", its default radio is off and the button says Resume

### Requirement: CON-500 The AI Gateway has a port of its own
The console SHALL offer the API of `docs/AI-GATEWAY.md` on 127.0.0.1 only, on `gateway_port`, only while `gateway_on` (off by default) and the console are on. That port SHALL serve no other route of the console, and the console's own port SHALL not serve the API. A port in use SHALL be shown in Settings and tried again; the console SHALL go on and SHALL never take another port. Turning it off SHALL close the port at once and cancel every open request.

#### Scenario: Off after an install
- **WHEN** a new console starts
- **THEN** nothing listens on `gateway_port`

#### Scenario: Two doors
- **GIVEN** the gateway is on
- **WHEN** a request asks the gateway for `/api/state`, `/` or `/sse/term`, and one with a right cookie asks the console's port for `/api/v1/ai/requests`
- **THEN** each gets 404

#### Scenario: Port in use
- **GIVEN** another program has the port
- **WHEN** the owner turns the gateway on
- **THEN** the console works, Settings says that the port is in use, and the gateway opens when the port is free

#### Scenario: Turned off
- **GIVEN** a running and a queued request
- **WHEN** the owner turns the gateway off
- **THEN** both are `cancelled` with `gateway_off` and the port is closed

### Requirement: CON-502 No web page and no tunnel
The gateway SHALL refuse with 403, before it reads the body: a `Host` that is not `127.0.0.1` or `localhost` with its port, any `Origin` or `Sec-Fetch-*` header, and any `Forwarded`, `Via`, `X-Forwarded-*`, `X-Dalan-*` or `X-Tunnel-Proof` header. It SHALL never send a CORS header or read or set a cookie.

#### Scenario: A web page
- **WHEN** a call has an `Origin` header, also `null` or the gateway's own address
- **THEN** it gets 403 `browser_refused` with no `Access-Control-*` header

#### Scenario: DNS rebinding
- **WHEN** a call has the `Host` `evil.example:8793`, `127.0.0.1` with another port, or none
- **THEN** it gets 403 `host_refused`

#### Scenario: Through a tunnel
- **WHEN** a call has one of the headers of a proxy, even empty
- **THEN** it gets 403 `forwarded_refused`

### Requirement: CON-503 Limits before work
The gateway SHALL limit connections at once, the time to send a call, the body, new requests and other calls per minute, and waiting requests, each by a setting. Over a limit it SHALL answer 413 or 429 with its code, start nothing and keep nothing. A body that is not `application/json` SHALL get 415.

#### Scenario: Too big
- **WHEN** a POST says a `Content-Length` over `gateway_body_kb`
- **THEN** it gets 413 `body_too_large` and the body is not read

#### Scenario: Queue full
- **GIVEN** `gateway_queue_max` requests wait
- **WHEN** one more comes
- **THEN** it gets 429 `queue_full` with `Retry-After`, and no chat is made

#### Scenario: Someone guesses
- **WHEN** a program sends many calls with a wrong `Authorization` header
- **THEN** each works as one with none, only the limits of every call count, and the log has no line about it

#### Scenario: A slow caller
- **WHEN** a call is not whole after `gateway_read_timeout` seconds
- **THEN** its connection is closed

### Requirement: CON-504 Ask for an answer
`POST /api/v1/ai/requests` SHALL take the fields of `docs/AI-GATEWAY.md` with their defaults, save the request, and answer 202 with a random `request_id` at once, never after the AI. A wrong or unknown field, account, model or effort SHALL be refused with its code, and nothing SHALL be saved or run.

#### Scenario: Only what is needed
- **WHEN** a program posts only `source` and `prompt`
- **THEN** it gets 202 and `queued`, and the request has engine and model `auto`, effort `medium` and 600 seconds

#### Scenario: A slow AI
- **GIVEN** an AI that answers after 30 seconds
- **WHEN** a program posts a request
- **THEN** the 202 comes before the AI has answered

#### Scenario: A wrong field
- **WHEN** a body has `"tools": true`, an empty prompt, or `"effort": "huge"`
- **THEN** it gets 400 and no request exists

### Requirement: CON-505 The same request once
With an `Idempotency-Key`, a POST with the same `source`, key and body SHALL give the first request with 200 and run nothing, also at the same moment and after a restart, while that request is kept. The same key with another body SHALL get 409 `idempotency_conflict`. The same body means the same fields with the same values, in any order; the sealed record SHALL keep a hash of it for this, and the hash SHALL never be logged.

#### Scenario: The answer was lost
- **GIVEN** a POST with a key whose answer never arrived
- **WHEN** the program sends it again, also after a restart of the console
- **THEN** it gets the same `request_id` and there is one chat

#### Scenario: Two at once
- **WHEN** ten equal POSTs with one key come at the same time
- **THEN** all have one `request_id` and one chat runs

### Requirement: CON-506 Read a request
`GET /api/v1/ai/requests/{request_id}` SHALL give `status` (`queued`, `running`, `completed`, `failed`, `cancelled` or `timeout`), `result`, `engine`, `model` and `error` as in `docs/AI-GATEWAY.md`. A final status SHALL never change. `result` SHALL be set only when `completed`, and `error` with a stable code only for the other final ones.

#### Scenario: From start to end
- **WHEN** a program reads a request while it waits, runs and is done
- **THEN** it gets `queued`, `running`, then `completed` with the answer and the engine and model that really ran

#### Scenario: Unknown
- **WHEN** the id is unknown or malformed
- **THEN** it gets 404 `not_found`

### Requirement: CON-507 Cancel a request
`POST /api/v1/ai/requests/{request_id}/cancel` SHALL stop a request: a queued one SHALL never run, and the program of a running one SHALL end. It SHALL be `cancelled` with `cancelled_by_client`; the owner's Stop, End or close of the chat gives `cancelled_by_owner`. A final request SHALL stay as it is, with 200.

#### Scenario: While it runs
- **WHEN** a program cancels a running request
- **THEN** it gets 200 and `cancelled`, the AI's process is gone, and a late answer changes nothing

#### Scenario: Too late
- **WHEN** a program cancels a completed request
- **THEN** it gets 200 with `completed` and the result

### Requirement: CON-508 Each request is a new chat of the console
Except for a refusal before work (CON-572), each request SHALL run once, in a new chat with no history and nothing of another chat. It SHALL use the runner, the accounts with their sign-in, and the Network connection of the console's normal chats.

#### Scenario: Two requests
- **GIVEN** a request that said "the word is apple"
- **WHEN** a second one asks for the word
- **THEN** it is a new session, and nothing the engine gets has "apple"

#### Scenario: Through the Network
- **GIVEN** a connection is on in Settings › Network
- **WHEN** a request runs, on Claude or Codex
- **THEN** its process has the console's local proxy address, as a normal chat has

### Requirement: CON-509 One queue for threads and requests
Requests SHALL wait in the console's one scheduler (CON-404 to CON-406): they SHALL share the places and the room of each account with the threads, at most `gateway_parallel` text and `gateway_project_parallel` project requests at once. With `auto` the router SHALL pick the model (CON-401 to CON-403). A named account SHALL be the only one tried. A suspended account SHALL never be used (CON-497). A usage limit SHALL end it with `usage_limit` unless CON-572 applies.

#### Scenario: The last place
- **GIVEN** one free place, a waiting thread task and a waiting request
- **WHEN** the queue moves
- **THEN** exactly one of them starts

#### Scenario: No room
- **GIVEN** every account is full
- **WHEN** a request comes
- **THEN** it stays `queued` and starts by itself when an account has room

#### Scenario: Suspended
- **WHEN** a request names a suspended account, or its account is suspended while it waits
- **THEN** it gets 422, or ends `failed`, with `account_suspended`

### Requirement: CON-510 Text only, by the engine's own options
A gateway chat without a project SHALL give the AI no tool that runs a command, reads or changes a file, reaches the network or starts another agent, by options of the engine and never by a sentence in the prompt. A tool that is called anyway SHALL be denied and end the request with `tool_refused`.

#### Scenario: No tools
- **WHEN** a text-only request runs, on Claude or Codex
- **THEN** the call to the model offers no such tool

#### Scenario: A file named in the prompt
- **WHEN** the prompt has `@/home/me/secret.txt`, `$skill`, or starts with `/compact`
- **THEN** the model gets these words as they are, no file or skill is read, and no command runs

#### Scenario: A tool in spite of all
- **WHEN** the engine reports a tool call or asks for a permission during a text-only request
- **THEN** it is denied, the process ends, and the request is `failed` with `tool_refused`

### Requirement: CON-511 Nothing of the owner in a request
Without a project, the AI SHALL get only the system prompt, the prompt and what the engine itself adds. It SHALL get none of the console's memory and rules, CLAUDE.md or AGENTS.md, hooks, skills, plugins, MCP servers or the engine's own memory. Its folder SHALL be empty and of no project. The console's markers in an answer SHALL be plain text. No prompt SHALL be on a command line.

#### Scenario: Marked texts
- **GIVEN** a marked text in the console's memory, the user's CLAUDE.md and AGENTS.md, a skill, a hook and an MCP server
- **WHEN** a text-only request runs, on Claude or Codex
- **THEN** no marked text reaches the model and no hook or MCP server starts

#### Scenario: A marker in the answer
- **WHEN** an answer has `[[console:remember]] x`, `[[console:end]]`, a handed task, an attachment or a pull request link
- **THEN** `result` has it as it is; nothing is proposed, ended, started, attached or watched

### Requirement: CON-512 Only the final answer
`result` SHALL be the text of the AI's final answer and nothing else: no thinking, earlier message, tool report, notice or system message. No answer SHALL be `failed` with `empty_answer`, and one over `gateway_result_kb` `result_too_large`, never a cut text.

#### Scenario: Words before the answer
- **WHEN** the engine sends thinking and a message, then its final answer
- **THEN** `result` is only the final answer

#### Scenario: A limit notice
- **WHEN** a named account answers with its usage limit notice
- **THEN** the request is `failed` with `usage_limit` and `result` is null

### Requirement: CON-513 Two times
`timeout_seconds` (`gateway_timeout` when not given, at most `gateway_timeout_max`) SHALL count from the start of the run; at its end the process SHALL be stopped and the request is `timeout` with `run_timeout`. The wait SHALL have its own limit, `gateway_queue_timeout`, from the POST and through a restart: `queue_timeout`.

#### Scenario: A long wait
- **GIVEN** a request with 10 seconds that waited 60 seconds for a place
- **WHEN** it starts and the AI answers in 5 seconds
- **THEN** it is `completed`

#### Scenario: A long run
- **WHEN** the AI works longer than `timeout_seconds`
- **THEN** the request is `timeout` with `run_timeout`, its process is gone, and a late answer changes nothing

### Requirement: CON-514 A restart never runs a request twice
The console SHALL save that a request runs before it starts the engine. After any stop, also a crash, a queued request SHALL go on, one that was running SHALL be `failed` with `interrupted_by_restart` and never run again, and a final one SHALL read the same. This SHALL be done before the port opens. An automatic update SHALL wait for a running request (CON-67).

#### Scenario: Killed
- **GIVEN** a running and a queued request
- **WHEN** the console is killed and starts again
- **THEN** the first is `failed` with `interrupted_by_restart`, the second runs once, and the engine was started once for each

### Requirement: CON-515 A request's chat in the console
Without a project the chat SHALL be on the Sessions page in the section of its program (CON-129), with the request's title and a badge that says it came through the API, and SHALL be followed live as any chat. It SHALL stay text only for ever, also opened again, copied or carried on; the Terminal tab SHALL not open it. While the request is open the owner SHALL only be able to stop it; a later message SHALL not change the result.

#### Scenario: Follow it
- **WHEN** MyApp's request runs
- **THEN** the section MyApp has its chat with its title, and the opened chat shows the answer as it comes

#### Scenario: The owner writes in it
- **GIVEN** a completed request
- **WHEN** the owner opens its chat and asks it to run a command
- **THEN** the AI has no tools, and the request's result is as before

### Requirement: CON-516 Settings of the gateway
Settings › AI Gateway SHALL have a switch, the port, the state (on, off, port in use), one sentence that any app on this computer can use the gateway while it is on, and which engines passed the check (CON-519). `console gateway` SHALL show whether it is on and its address, and SHALL switch it, set the port and set each `gateway_*` limit. The page's routes SHALL be behind the console's lock and CSRF check.

#### Scenario: Turn on
- **WHEN** the owner turns the switch on
- **THEN** the port answers, and the page shows the address and who can use it

#### Scenario: Without the lock
- **WHEN** a call to `/api/gateway` has no login of the console
- **THEN** it gets 401

#### Scenario: A wrong port
- **WHEN** the owner sets the console's own port, or 80
- **THEN** it is refused and the old one stays

### Requirement: CON-517 No secret in a log
No log, error or report of the console SHALL have an `Authorization` header of a call, a prompt, a system prompt, a title or an answer of a request. The activity log SHALL have for each request its id, source, engine, model, account, status, error code and sizes, and each change of the switch and port.

#### Scenario: Look for them
- **GIVEN** a request with a marked prompt, title and answer, and a call with a marked `Authorization` header
- **WHEN** the activity log, the errors of the health check and stderr are read
- **THEN** none of the marked texts is there, and the request's id is

### Requirement: CON-518 How long a request is kept
Requests SHALL be sealed files of their own in the console's folder; the version of the store SHALL stay. The prompts SHALL leave the file when the request is final. A final request SHALL be deleted after `gateway_keep_hours`, or earlier as the oldest over `gateway_keep_max`; its chat SHALL stay.

#### Scenario: Too old
- **WHEN** `gateway_keep_hours` have passed since a request ended
- **THEN** a read gets 404 `not_found` and its chat is still in the console

#### Scenario: The version before
- **GIVEN** a console with requests
- **WHEN** the version before starts on the same folder
- **THEN** it starts and has its settings and sessions

### Requirement: CON-519 The console checks that an engine is text only
Before an engine's first text-only request, and again after a start of the console or a change of the engine's program, the console SHALL check CON-510 and CON-511 on the installed program, with a made-up key and a model server of its own on this computer: no account, no usage. An engine that does not pass, or gives no answer in `gateway_check_timeout`, SHALL not be used for text-only requests: left out for `auto`, else refused with `text_only_unavailable`.

#### Scenario: An engine that changed
- **GIVEN** a new version of an engine that offers a tool in spite of the options
- **WHEN** a request names this engine, and another says `auto`
- **THEN** the first ends with `text_only_unavailable`, the second runs on the other engine, and Settings says why

#### Scenario: No account in the check
- **WHEN** the check runs
- **THEN** the engine gets no token or sign-in of an account, and nothing leaves the computer

### Requirement: CON-520 A project's Plugins tab
Project settings SHALL have a Plugins tab with one row for each plugin of the project, built-in and custom (CON-185),
that says its state for this project in words and installs, turns on and turns off that plugin at once, without "Save
changes". The request SHALL name only a known project and a known plugin.

#### Scenario: The states
- **WHEN** the owner opens the Plugins tab
- **THEN** each row says: not installed on this computer, installed but off in this project, or on in this project
- **AND** a plugin that is not installed has "Install and turn on", which installs it for the whole computer and turns it on
  in this project only, and the page says so; the others have a switch, and turning off asks first (CON-267)

#### Scenario: A job
- **WHEN** an install or a switch runs
- **THEN** its row is busy, also after the dialog is closed and opened again, and says why it failed (CON-118)

#### Scenario: A missing plugin
- **GIVEN** RTK is not on the computer
- **WHEN** the owner opens the Plugins tab of project x and presses "Install and turn on" on RTK
- **THEN** RTK is installed, turned on in x, the row is busy until it ends, and then says "On in this project"

#### Scenario: Unsaved instructions
- **GIVEN** the owner typed instructions and did not save
- **WHEN** they turn a plugin on in the Plugins tab
- **THEN** the typed instructions are still there, not saved

### Requirement: CON-521 Reindex a project from its settings
While codebase-memory is on in a project, its row in the Plugins tab SHALL have Reindex (CON-268): it indexes every folder
of the project, shows that it runs, takes no second run at the same time, and then says that the index was built, or why
not. When the console built the project's index since it started, the row SHALL say when; otherwise it SHALL say no time.

#### Scenario: By hand
- **WHEN** the owner presses Reindex on a project with two folders
- **THEN** both folders are indexed, the button is busy meanwhile, and the row then says when the index was built

### Requirement: CON-538 Owner control of project chats
Settings › AI Gateway and `console gateway` SHALL let only the owner allow project chats (off on installation or upgrade), pick a chat mode (initially `acceptEdits`) and change the project running limit (initially one). The page SHALL confirm Full access. A request SHALL never set mode, tools, engine arguments or environment.

#### Scenario: Not allowed yet
- **WHEN** a program names a project before the owner allows project chats
- **THEN** the gateway returns 422 `projects_off` and starts nothing

#### Scenario: The owner changes their mind
- **WHEN** the owner cancels the Full access question
- **THEN** the previous mode stays

### Requirement: CON-539 Only a registered project
The optional `project` SHALL name one registered project (first folder) or give the full path of a registered folder after resolving links. Unknown, ambiguous and missing folders SHALL give distinct 422 errors. The same project and folder MUST still be valid at launch.

#### Scenario: Shared folder
- **WHEN** the path belongs to two projects
- **THEN** the gateway returns 422 `project_ambiguous`

#### Scenario: Unregistered folder
- **WHEN** a program names a subfolder or a link outside the registered folders
- **THEN** the gateway returns 422 `unknown_project`

### Requirement: CON-540 Files for the AI
Only a project request SHALL take `files`, a bounded array of paths relative to its selected folder. Absolute paths, parent traversal and links out SHALL be refused. The list SHALL tell the AI what to work on without restricting its other tools.

#### Scenario: A path changes
- **WHEN** a link replaces a folder while the request waits and points outside the project
- **THEN** the request fails with `invalid_file` before the engine runs

### Requirement: CON-541 A normal project chat
A project request SHALL open a new chat with its project, program name, chosen account, normal tools, agents, skills, settings, environment, network and deny rules. Its system prompt SHALL add to the normal instructions. An unsupported mode SHALL give `mode_unsupported`. The chat SHALL show questions and permissions while the request stays running. The owner can stop it. Only the exact final answer SHALL go to the client.

#### Scenario: A tool is refused
- **WHEN** the owner refuses a tool and answers a question
- **THEN** the AI can finish and the client gets the final text with its line breaks

#### Scenario: A Codex project
- **WHEN** a program names a Codex account with a supported mode
- **THEN** the chat runs in the project on that account with its normal protected paths

### Requirement: CON-542 Account and project choices
`GET /api/v1/ai/options` SHALL list accounts with name, engine and usability and, only while enabled, project names. It SHALL expose no path, email or token. The usual Host, browser, proxy and rate checks SHALL apply.

#### Scenario: Untrusted call
- **WHEN** a browser, a proxy or a call with a wrong `Host` asks for choices
- **THEN** no choices are returned

### Requirement: CON-543 Project runs and stops
Project requests SHALL have their own running limit. They SHALL keep the request ID, idempotency, polling, two deadlines and restart rules. Cancellation, timeout and turning off the gateway SHALL stop the process tree including child commands.

#### Scenario: One project run
- **WHEN** a project chat waits for the owner and the project limit is one
- **THEN** a second project request waits and a text request can finish

#### Scenario: Restart during a request
- **WHEN** the console restarts while a project request runs
- **THEN** the request fails once and using the same key returns that request

### Requirement: CON-544 The gateway needs no token
Any program on this computer SHALL be able to use the gateway while it is on, with no token or login. An `Authorization` header SHALL be ignored and never logged. The console SHALL make no token for the gateway, and SHALL delete the `gateway.token` of an older version at its start. Only the calls of the gateway's API get in without the console's lock; CON-502 and CON-503 SHALL hold for each.

#### Scenario: No header
- **WHEN** a program on this computer posts a request and reads it with no `Authorization` header
- **THEN** it gets 202 and then the answer

#### Scenario: An old header
- **WHEN** a call has the token of an older version, a wrong one or two `Authorization` headers
- **THEN** it works in the same way, and no log has the header

#### Scenario: The old file
- **GIVEN** a `gateway.token` of the version before
- **WHEN** the console starts
- **THEN** the file is gone, and the other files, also one that a link leads to, are as before
- **AND** a missing file is no error

### Requirement: CON-545 A switch for speech to text on this device
Settings → Language SHALL offer "Speech to text on this device (test)", on by default for supported Persian dictation. This browser SHALL remember choices across reloads and language changes. The note SHALL state local audio privacy. Settings SHALL show nothing about downloading: no button, size, progress or status. Switching on SHALL prepare the files. On, use only local Persian recognition and request Persian for other languages (CON-43). Off, use browser dictation.

#### Scenario: Off
- **GIVEN** a browser where the owner switched local recognition off
- **WHEN** the owner dictates
- **THEN** the browser's own recognition is used, and no speech file, worker or microphone stream of the page is opened

#### Scenario: On
- **WHEN** the owner turns it on and presses the microphone on a Persian page
- **THEN** the browser's own recognition is not started, and the page's own recogniser hears the microphone

#### Scenario: English
- **GIVEN** the switch is on and the dictation language is English
- **WHEN** the owner presses the microphone
- **THEN** the page asks for Persian and starts neither a microphone nor the browser's own recognition

#### Scenario: Settings
- **WHEN** the files are coming or ready
- **THEN** Settings shows only the language and the switch with its note, and no message about it

### Requirement: CON-546 The console brings the speech files
The recogniser and its Persian model SHALL come to the page only from the console, behind its lock (CON-26). The console SHALL download them only on an authenticated preparation request, from addresses fixed to one commit, and SHALL use a file only when its size and SHA-256 are the ones written in the program. No request SHALL be able to choose an address, a path or a hash. The files SHALL be neither in the repository nor in the program; the docs SHALL name their source and license.

#### Scenario: Without the lock
- **WHEN** a request for the state, the download or a file has no login, or a POST has no CSRF token
- **THEN** it gets 401 or 403, and nothing is downloaded

#### Scenario: A wrong file
- **WHEN** the downloaded bytes are not the ones of the fixed SHA-256, or are more than its size
- **THEN** the state is failed, no file stays, and the page gets none

#### Scenario: Changed on the disk
- **GIVEN** a file in the data folder with other bytes
- **WHEN** the page asks for it
- **THEN** it gets 404

#### Scenario: Another name
- **WHEN** a request asks for a file by a path or an unknown word
- **THEN** it gets 404

### Requirement: CON-547 Words appear while speaking and are corrected at the end
With CON-545 on, the heard words SHALL appear in the message box while the owner speaks, after the text already there. A corrected or final version SHALL replace the live words, never repeat them. Text that the owner types meanwhile SHALL stay. Pressing the button again SHALL stop the microphone at once and then write the final words. Sending SHALL stop it, and no later word SHALL reach the box. Leaving the chat and hiding the page SHALL do the same.

#### Scenario: Live, then final
- **GIVEN** the box holds "hello"
- **WHEN** the owner speaks and the recogniser gives open words, then final ones
- **THEN** the box shows "hello" with the open words, then "hello" with the final words once

#### Scenario: Typing meanwhile
- **WHEN** the owner types after or before the heard words while speaking
- **THEN** the typed text stays, and the next words come at the place of the heard ones

#### Scenario: Send
- **WHEN** the owner sends the message while speaking
- **THEN** the microphone is free and later words do not come into the box

#### Scenario: Hidden page
- **WHEN** the owner leaves the chat or hides the page
- **THEN** every track of the microphone is stopped

### Requirement: CON-548 Speech on this device never hangs
An unsupported browser, too little memory, a missing or refused microphone or a failed download SHALL give one clear message in the page's language that says where to turn it off, without listening. A failed preparation SHALL show it at the microphone only, and a press SHALL try again. While files come, the button SHALL be unavailable and its name SHALL say any known percent. The files SHALL stay in browser storage and come again when gone. A refused microphone follows CON-46.

#### Scenario: Failed download
- **WHEN** the console cannot get the files
- **THEN** a note at the microphone says so, and the next press tries again

#### Scenario: A worker that does not answer
- **WHEN** the worker stops answering while loading
- **THEN** the page releases the microphone, ends the worker and says the download failed

#### Scenario: Damaged browser copy
- **WHEN** a kept file has the right size but the wrong SHA-256
- **THEN** the worker gets a new copy from the console before using it

#### Scenario: Refused microphone
- **WHEN** the browser refuses the microphone
- **THEN** the steps of CON-46 show and the button is not active

#### Scenario: Kept in the browser
- **GIVEN** the files were loaded once
- **WHEN** the page loads again and the owner speaks
- **THEN** no file comes from the console; after the browser deleted them, they come again

### Requirement: CON-549 Only the speech worker may run WebAssembly
The Content-Security-Policy of the page and of every other answer SHALL stay without `unsafe-eval` and `wasm-unsafe-eval`. Only the answer of the speech worker's script SHALL have `wasm-unsafe-eval`, and its policy SHALL allow a connection to the console alone. No policy SHALL name another host.

#### Scenario: The worker
- **WHEN** a browser with these policies starts the worker
- **THEN** it compiles the recogniser, and the page itself cannot compile WebAssembly

### Requirement: CON-550 Prepare Persian speech after startup
When enabled and supported, the page and installed PWA SHALL prepare local Persian speech after the main UI is ready, sharing pending work and verified files. They SHALL NOT ask for the microphone or listen before a deliberate press on a usable recogniser. A ring around the composer microphone SHALL show accessible, localized byte progress, indeterminate when unknown. A long press SHALL open the language menu also while preparing.

#### Scenario: First visit
- **WHEN** a supported Persian page opens without a saved choice
- **THEN** chat remains usable during preparation and the microphone becomes available automatically after verification and worker startup

#### Scenario: Connection lost
- **WHEN** a download fails or the device goes offline
- **THEN** the page allows a retry and can resume preparation on reconnection without opening a microphone

#### Scenario: Cancel
- **WHEN** the owner turns the switch off or leaves Persian during preparation
- **THEN** the ring clears and a late worker result cannot start listening or replace the new state

#### Scenario: Unsupported browser
- **WHEN** local recognition cannot run and no choice was saved
- **THEN** the page skips automatic download and leaves the existing browser controls available where supported

#### Scenario: Language while preparing
- **WHEN** the owner holds the microphone during preparation
- **THEN** the language menu opens and nothing listens

### Requirement: CON-551 The models of each account come from its own program
The console SHALL read the models of every signed-in, not suspended account from the account's own program: Codex's `model/list` with
every page of it, and the `models` of Claude Code's `initialize` answer. It SHALL use the account's existing sign-in, send no message
to a model and keep no other part of the answer. Hidden models and unsafe names SHALL be left out. Each account's list SHALL be kept
on the PC apart from the others.

#### Scenario: Two pages of Codex
- **GIVEN** `model/list` gives gpt-a and a `nextCursor`, and then gpt-b
- **WHEN** the console reads the account
- **THEN** Codex's models have gpt-a and gpt-b, and Codex was asked for nothing but `initialize` and `model/list`

#### Scenario: A new Claude model
- **GIVEN** Claude Code lists `claude-nova-7` for the account
- **WHEN** the console reads the account
- **THEN** it is in the Claude models and on, and Claude got no user message

### Requirement: CON-552 The model lists are read once a day
The console SHALL read an account again when its last good read is `models_refresh_hours` old (24; 0 turns this off), also when that time
passed while the console was off, and an account never read soon after it is there. A failed read SHALL be tried again after
`models_refresh_retry` seconds. The times SHALL be kept over a restart. One run SHALL go at a time.

#### Scenario: A day was missed
- **GIVEN** the last good read was 30 hours ago
- **WHEN** the console starts
- **THEN** it reads the lists again by itself

#### Scenario: A restart on the same day
- **GIVEN** the lists were read an hour ago
- **WHEN** the console starts again
- **THEN** it reads nothing and still has the lists

### Requirement: CON-553 Refresh from server
⚙︎ Settings › Models SHALL have a "Refresh from server" button that reads every account now, whatever the daily time. While it runs the page SHALL
show how many accounts are done, and a second press SHALL start no second run. The page SHALL show the time of the last good read of
each engine and, for each account that failed, its name, the reason and what to do, in Persian and English.

#### Scenario: The owner presses it
- **GIVEN** the lists were read an hour ago
- **WHEN** the owner presses Refresh from server
- **THEN** the button is busy, the page shows the progress, then the new time and the new models

#### Scenario: One account fails
- **WHEN** one account is signed out
- **THEN** its line says that it is signed out and to sign in again, and the other accounts are up to date

### Requirement: CON-554 Only a complete, fresh answer removes a model
A model from a program SHALL leave the lists only after a complete, fresh answer of a signed-in account without it: at once for Codex,
after `models_missing_reads` such answers in a row for Claude, whose answer has no time. Any other answer (signed out, failed, empty, slow,
old, cut, or a Claude answer with none of the full names it had) SHALL change nothing. Models added by hand, local models, switches,
ratings and sessions SHALL stay.

#### Scenario: Retired
- **GIVEN** the kept lists have gpt-old and claude-old-1
- **WHEN** complete answers no longer have them
- **THEN** gpt-old is gone after one answer and claude-old-1 after two, and a model of the same name that was added by hand stays

#### Scenario: Not a good answer
- **WHEN** the next answer is signed out, an error, empty, late, older than `models_refresh_fresh`, or cut after its first page
- **THEN** the lists are as before, and the reason is shown

#### Scenario: An off model
- **GIVEN** the owner turned a model off
- **WHEN** the lists are read again
- **THEN** it is still off

### Requirement: CON-555 Pickers and routing follow the account
Every model picker, the effort gauge and the router SHALL use the lists that were read: the program's own name for a model with no better
one, only the effort levels the model lists, and only the models of the account that will run it. A model added by hand SHALL be offered
on every account of its engine. Before the first good read the console SHALL use the lists it always had.

#### Scenario: An account without the model
- **GIVEN** the account `big` lists `claude-nova-7` and the account `small` does not
- **WHEN** a chat is on `small`
- **THEN** its model menu has no `claude-nova-7`, and the router gives a task on that model only to `big`

#### Scenario: The model's own levels
- **GIVEN** Claude Code lists only low and high for `claude-nova-7`
- **WHEN** a chat is on that model
- **THEN** the gauge has two steps, and the router never gives a task another level on it

### Requirement: CON-556 The service worker brings the speech files
After startup the service worker SHALL fetch the speech files in the background, check their size and SHA-256, and keep them where
the recogniser reads them. A file kept and right SHALL not be fetched again, and pages SHALL share one transfer. Its progress SHALL
reach the microphone. Where no service worker answers, the speech worker SHALL bring the files itself. Switching off or leaving
Persian SHALL stop the transfer when no page wants it.

#### Scenario: Startup
- **WHEN** a supported Persian page opens with no kept files
- **THEN** the service worker fetches them once and the speech worker fetches none

#### Scenario: Progress and off
- **WHEN** the files are coming and the owner switches local recognition off
- **THEN** the transfer stops

#### Scenario: No service worker
- **WHEN** the browser runs no service worker
- **THEN** the speech worker fetches the files and dictation works

### Requirement: CON-557 One place says which account may get work
The scheduler, the main session's move, the AI Gateway, the usage report, a new chat and the check before a start SHALL ask one
place whether an account may get work, or why not: deleted, suspended or signed out. By itself the console SHALL pick only such an
account. It SHALL pick the machine's own sign-in (`pc`) only when its engine has no other account, or when it is the one default
(CON-321) or the main session's account.

#### Scenario: A main session on Codex hands work to Claude
- **GIVEN** a main session on Codex, the Claude account `a1`, and `pc` signed out of Claude
- **WHEN** it hands a task that needs Claude
- **THEN** the thread runs on `a1` with a model that is on, and nothing is started on `pc`

### Requirement: CON-558 A refused sign-in takes an account out until it works again
When an engine refuses an account's sign-in, in a turn or in Claude's usage read (401), the console SHALL give it no work by
itself, also after a restart, until its sign-in changes, a turn on it works or its usage is read. A usage limit, a busy server
and a network failure SHALL NOT do this. A turn that works on `pc` SHALL count as signed in at once. The owner's own message
SHALL still go to it. The console SHALL keep only a short hash of the sign-in.

#### Scenario: A refused sign-in and a new one
- **GIVEN** the accounts `a1` and `b1`, and Claude refuses the sign-in of `a1`
- **WHEN** tasks are queued, the console restarts and more tasks are queued
- **THEN** they run on `b1`; after a new token for `a1` a task may run on `a1` again

#### Scenario: Another failure
- **WHEN** the usage read of an account answers 500, or a turn on it meets a usage limit
- **THEN** the account is not signed out

#### Scenario: This computer's own sign-in is back
- **GIVEN** Claude's program said that `pc` is signed out
- **WHEN** a turn on `pc` works
- **THEN** `pc` counts as signed in at once, not only when the program is asked again

### Requirement: CON-559 A deleted account is gone at once
Deleting an account SHALL take it out of every list, cache and choice at once. If it was the default, the default SHALL move to
another account of its engine that may get work, else to `pc` unless it is signed out, else to the other engine's. Nothing SHALL
run on `pc` in the place of a deleted account: a chat on it SHALL refuse the message with its name and what to do. Work a limit
paused on it SHALL go back to the queue only where automatic resume is on and did not give up.

#### Scenario: The default is deleted
- **GIVEN** the default `a1`, the account `b1` and an open chat on `a1`
- **WHEN** the owner deletes `a1` and sends a message in that chat
- **THEN** the default is `b1`, the message is refused and nothing is started; after a restart the default is still `b1`

#### Scenario: Paused work where automatic resume is off
- **GIVEN** a thread a limit paused on `a1`, in a project with automatic resume off
- **WHEN** the owner deletes `a1`
- **THEN** the thread stays paused and nothing is started

### Requirement: CON-560 A pinned account is never replaced
A task whose account was named by the owner or the main session SHALL NOT run on another one. When that account was deleted, is
suspended or is signed out, the task SHALL wait, and its card and one message to the main session SHALL say why and what to do.
It SHALL go on when the account may get work again or another account is named.

#### Scenario: Deleted while the task waits
- **GIVEN** a waiting task pinned to `b1`
- **WHEN** the owner deletes `b1`
- **THEN** the task does not start, and the main session is told once that `b1` is not there any more; after a setup with `a1` it runs on `a1`

### Requirement: CON-561 The account is checked again at the start of a task
Just before a task is sent, its account and model SHALL be checked again; when they may not be used the task SHALL go back to the
queue, not counted as a failed start. A task whose sign-in was refused SHALL go back too and go on in its own session, told to
check what was already done, on another account that fits; the main session SHALL be told. After `route_start_tries` refusals of
one account it SHALL fail.

#### Scenario: Refused in the middle
- **GIVEN** a thread on `a1` that already used a tool, and the account `b1`
- **WHEN** Claude refuses the sign-in of `a1`
- **THEN** the same task goes on on `b1` in the same session, once, and the main session hears which account needs a new sign-in

### Requirement: CON-562 The console says why no account takes a task
When no account may take a task, its card and one message to the main session SHALL name each account and its reason. The usage
report, the gateway's options and the page SHALL say that a signed-out account needs a new sign-in. The task SHALL start by
itself when an account may get work again.

#### Scenario: Nobody is signed in
- **GIVEN** a task that needs Claude, `a1` refused and `pc` signed out
- **THEN** the task waits, the reason names `a1`, and the usage report marks it; after a new token for `a1` the task runs

### Requirement: CON-563 The maximum of parallel threads is in Settings
Settings › Models SHALL show `thread_max` as a number field beside the other settings of child threads, with the console's bounds.
The default SHALL stay 3. A value that is no whole number inside the bounds SHALL be refused. A new value SHALL count at once: a
higher one SHALL start waiting threads that fit, a lower one SHALL only hold back new starts and never stop a running thread. It
SHALL never give more places than the accounts' room (CON-405).

#### Scenario: Raise and lower
- **GIVEN** `thread_max` is 1, `A` works and `B` is queued
- **WHEN** the owner sets 2, and later 1 again
- **THEN** `B` starts by itself after the first change, and both go on after the second one

#### Scenario: Out of bounds
- **WHEN** 0, 21 or 2.5 is sent
- **THEN** it is refused and the saved maximum stays

### Requirement: CON-564 The threads list shows the places
The threads list SHALL show on top how many threads work now in all projects, the places now (CON-405), the maximum, why there are
fewer places than the maximum, and the next known reset. The scheduler's own numbers SHALL be the only source: `GET /api/threads`
SHALL return them as `capacity`, and the queue in the reports to the main session (CON-147) SHALL say the same ones.

#### Scenario: Fewer places than the maximum
- **GIVEN** `thread_max` is 4, the accounts give 2 places and `A` works
- **THEN** the list says 1 running, 2 places now, maximum 4, and that the accounts' room is the reason

### Requirement: CON-565 A waiting thread says why
Each queued, ready or blocked thread SHALL say on its card, without opening anything, the reason of the scheduler's last look: places,
room, account, model, files, prerequisites, another try at a set time, or its own chat that answers now. It SHALL name the threads
that hold it back, and each account with its own reason. A reason the owner can change SHALL have its button. The text for the
main session SHALL come from the same record.

#### Scenario: The same files
- **GIVEN** `A` touches `web/` and works
- **WHEN** `B` with `touches: ["web/a.css"]` is queued
- **THEN** the card of `B` says it changes the same files as `A`

#### Scenario: A signed-out account while every place is taken
- **GIVEN** `thread_max` is 1, `A` works, and `B` is pinned to an account that was deleted
- **THEN** `B` says that this account is gone, not that it waits for a place

### Requirement: CON-566 The queue is live
A change of the places, of the maximum or of a thread's reason SHALL reach every open main chat with threads without a reload.

#### Scenario: A new maximum
- **GIVEN** an open main chat with threads
- **WHEN** the maximum is changed on another device
- **THEN** its threads list shows the new numbers

### Requirement: CON-567 The states are told apart
Queued, blocked, waiting for CI, failed and running SHALL each have their own word and icon in the threads list, never only a color.
"Waiting for CI" SHALL be only for a thread that waits for the checks or the runs of its own pull request; one that waits for its own
background task SHALL say so, and any other wait for work outside stays "Waiting" (CON-479).

#### Scenario: Two waits
- **GIVEN** `A` waits for the checks of its pull request and `B` for its background task
- **THEN** `A` says "Waiting for CI" and `B` "Waiting for its background task"

### Requirement: CON-568 Only a thread at work counts as running
A thread that waits for an answer, a reset, work outside or a look holds no place: it SHALL NOT count as running and SHALL be counted
apart. A thread that waits for a permission, and a running request of the AI Gateway, hold a place and SHALL count.

#### Scenario: A question
- **GIVEN** `A` works and `B` waits for the owner's answer
- **THEN** 1 is running, and 1 waiting thread holds no place

### Requirement: CON-569 Only a known reset that helps
A waiting thread SHALL show a reset only when it is known and is one of an account this thread could use, never a guess. With more
than one reason it SHALL show the one that stays when the others are gone: the account or model first, then room, files and place.

#### Scenario: Another account's reset
- **GIVEN** `B` is pinned to `a1`, where `A` works, and `b1` is full until 14:30
- **THEN** `B` says that `A` takes the place on `a1`, and shows no reset

#### Scenario: Pinned to a full account
- **GIVEN** `B` is pinned to `b1`, which is full until 14:30
- **THEN** `B` says that `b1` reached its limit and that its reset is at 14:30

### Requirement: CON-570 Independent minimum for AI Gateway requests
Text and project requests SHALL use the inclusive `gateway_quota_min` percentage of remaining quota, independent of thread bands and recovery margin. Full accounts remain unavailable. Shared places, account and model restrictions, unknown quota rules and thread policy SHALL stay unchanged. Settings › AI Gateway SHALL save whole percentages from 1 to 99, default 2 even on upgrade, and immediately recheck waiting requests.

#### Scenario: Room below the thread minimum
- **GIVEN** a thread minimum of 20% and a Gateway minimum of 2%
- **WHEN** an otherwise available account has 17% or exactly 2% left
- **THEN** either kind of request can start, even after a low reading, while a new thread waits
- **AND** at 1% or zero both kinds of request wait

#### Scenario: Change while queued
- **GIVEN** a request waiting at 17% with the Gateway minimum at 20%
- **WHEN** the owner lowers the minimum to 17%
- **THEN** the request starts without a restart or another request

#### Scenario: Saved setting
- **WHEN** the owner opens AI Gateway after upgrading
- **THEN** the minimum starts at 2%, rejects fractions and out-of-range values and keeps a saved choice after reload

#### Scenario: Find both limits
- **WHEN** the owner opens AI accounts in Persian or English
- **THEN** one line shows both current limits and opens the corresponding settings section for each

### Requirement: CON-571 Known room comes first
For a gateway model the scheduler SHALL prefer an eligible account with known room to one with unknown usage, even the default. It SHALL keep an account that refused a gateway request for usage full until its known reset.

#### Scenario: An old reading
- **WHEN** the default has stale usage and another eligible account has known room
- **THEN** the gateway picks the second account

#### Scenario: A late reading
- **WHEN** a gateway account refused until a known reset and a usage read shows room before then
- **THEN** the scheduler still skips the account

### Requirement: CON-572 A refusal before work
On a clear usage refusal before any answer text or tool, an unpinned text or project request SHALL return to the queue with its ID, original queue deadline and any engine and model choices. It SHALL wait for known room and skip each refusing account until its reset, or for this request if unknown. A named account, any work or doubt SHALL end in `usage_limit`. Cancellation, timeout and switching off SHALL win.

#### Scenario: Another account
- **WHEN** the first account refuses before work and a second has room
- **THEN** the same request completes on the second account

#### Scenario: No room
- **WHEN** all fitting accounts refuse before work
- **THEN** the request waits without looping, even after restart, until room, cancellation, timeout or switch-off

#### Scenario: Work may have started
- **WHEN** an answer, streamed fragment, tool or unknown event precedes the refusal
- **THEN** the request fails once with no result

### Requirement: CON-573 A past limit looks past
In the chat and history a usage limit notice SHALL show when it happened if known. Once its known reset passes the line SHALL say so in muted text in Persian or English. A current limit SHALL remain red.

#### Scenario: Reopen after reset
- **WHEN** the owner sees a limit before reset and reads it again after reset
- **THEN** the red line with the time becomes a muted past limit with that time

### Requirement: CON-574 Tasks is a place of its own
The console SHALL have a place named "Tasks" («کارها») with two routes: `#tasks`, the list, and `#tasks/<id>`, one task. Its tab SHALL be current on both. Back SHALL go from a task to the list. A route of a task that is gone SHALL show the list.

#### Scenario: Open and back
- **GIVEN** a task in the list on a phone
- **WHEN** the owner opens it and goes back
- **THEN** the address is `#tasks/<id>`, then `#tasks`, and the Tasks tab is current all the time

### Requirement: CON-575 A task is kept on the server
A task SHALL have one title, one description that may be empty, and one status (CON-596), and SHALL be kept in the console's sealed store, the same on every device and after a restart. The store's version SHALL stay the same. The title SHALL be written by the owner, be needed, and never be copied into the description.

#### Scenario: Restart
- **GIVEN** a task with a title, a description, a status and a project
- **WHEN** the console stops at once and starts again
- **THEN** `GET /api/task` gives the same title, description, status, project and `rev`

#### Scenario: An older console
- **GIVEN** a store with tasks
- **WHEN** a console that knows no tasks changes a setting in it
- **THEN** the tasks are still there for the newer one

#### Scenario: Only a title
- **WHEN** the owner adds a task with the title "Fix the login" and no description
- **THEN** its description is empty

### Requirement: CON-576 Writing a task runs no AI
Making a task and changing it SHALL start no engine, open no session and send no message. The same new task sent twice SHALL be one task.

#### Scenario: Only kept
- **WHEN** the owner makes a task, then changes its title, description and status
- **THEN** no engine was started

#### Scenario: Sent again
- **GIVEN** a new task whose answer was lost on the way
- **WHEN** the page sends the same request again
- **THEN** there is one task

### Requirement: CON-577 A task keeps its files
A task SHALL take the files of the console's upload (CON-304, CON-381), at most `task_files_max` (30), each with a number that never changes. A file SHALL belong to one task. It SHALL stay while the task has it, whatever the store's age and size limits say, and go when it is taken out of the task or the task goes, unless a chat has it too.

#### Scenario: Not cleaned up
- **GIVEN** a task with `plan.txt` and an old file of no chat
- **WHEN** `files_keep_days` cleans the store
- **THEN** the old file is gone and `plan.txt` still downloads

#### Scenario: Another task
- **WHEN** a second task names a file of the first one, or an id that does not exist
- **THEN** it is refused and nothing changes

### Requirement: CON-578 The project is optional while drafting
A task SHALL be made and edited without a project. The owner SHALL link, change or remove an existing project of the console; an unknown or archived one SHALL be refused. When a linked project is renamed the task SHALL follow it. When it is removed the task SHALL stay and not be runnable.

#### Scenario: Link later
- **GIVEN** a task without a project
- **WHEN** the owner links the project `work`
- **THEN** the task has it, and nothing was started

#### Scenario: Project removed
- **GIVEN** a task linked to `work`
- **WHEN** `work` is removed from the console
- **THEN** the task and its content stay, and `can_run` is `project_gone`

### Requirement: CON-579 No change is lost to another device
Each task SHALL have a revision `rev` that grows with every change. A change that names an older `rev` SHALL be refused with 409 `changed` and the task as it is now. The limits `tasks_max` (500), `task_title_max` (120), `task_text_max` (100000 characters of a description) and `task_files_max` SHALL be settings; more SHALL be refused with 400 and never cut.

#### Scenario: Two devices
- **GIVEN** a phone and a computer that show the same task
- **WHEN** both change its title at the same time
- **THEN** one succeeds, and the other gets 409 with the title that won

### Requirement: CON-580 A rewrite only writes
"Rewrite with AI" SHALL be one text-only run (CON-510) that gets the task's title, its description and its files, and writes a new description. It SHALL never run the task, use a tool, or make a session, a thread or a run. It SHALL need a description or a file. While it runs the task SHALL take no change and no run; the owner SHALL be able to cancel it. When it does not finish the task SHALL stay as it was.

#### Scenario: Everything is read
- **GIVEN** a task with a description, a photo and `notes.txt`
- **WHEN** the owner presses Rewrite with AI
- **THEN** one engine run without tools gets the title, the description, the photo and the words of `notes.txt`
- **AND** the project's main session hears nothing, and the list of sessions is the same

#### Scenario: What it reads of a file
- **WHEN** a task has a photo, a text file of at most `task_rewrite_file_kb` (200) and a film
- **THEN** the engine gets the photo as a picture, the words of the text file, and only the name, type and size of the film

#### Scenario: Not finished
- **WHEN** it fails, is cancelled, takes longer than `task_rewrite_timeout` (180 s), or the console restarts
- **THEN** the task has its description and files as before

#### Scenario: Limit
- **WHEN** the engine answers that the account is full
- **THEN** the task has its old description, `rewrite_error` is `limit`, and it can be edited

### Requirement: CON-581 A rewrite can be undone
A successful rewrite SHALL replace only the single description. The page SHALL offer one action in one place. It starts as Rewrite, asks first with the file count and account usage, and becomes Undo after success. Undo SHALL restore the original words, including an empty description, also after repeated rewrites without an edit between them. After Undo or a saved change to the description, the action SHALL be Rewrite again.

#### Scenario: Older pages
- **WHEN** an older page asks for the earlier text of a rewritten task
- **THEN** the console still has it

#### Scenario: Confirm or cancel
- **WHEN** the owner opens Rewrite for a task with files
- **THEN** the dialog explains replacement, Undo, the files and usage, and Cancel sends nothing

#### Scenario: Restore
- **GIVEN** a rewritten task
- **WHEN** the owner opens it again and presses Undo
- **THEN** the original description and files are there and the only rewrite action is Rewrite

#### Scenario: Edited after the rewrite
- **WHEN** the owner changes and saves the rewritten description
- **THEN** the page offers Rewrite again and no Previous or Undo action

#### Scenario: A file the AI forgot
- **GIVEN** a task with two files
- **WHEN** the AI's text names none of them
- **THEN** the task still has both, and a run sends both

### Requirement: CON-582 Run needs a project and a yes
Run SHALL be off until the task is linked to an existing project that has a main session, and while archived. A request to run SHALL name that same project and carry the owner's confirmation; without them it SHALL be refused and change nothing. A run SHALL never choose or link a project, or make a main session. The page SHALL ask first, naming the task and the project.

#### Scenario: No project
- **GIVEN** a task without a project
- **WHEN** a run is asked for, also when the request itself names a project
- **THEN** it is refused with `no_project`, and the task still has no project

#### Scenario: Not confirmed
- **WHEN** a run is asked for without `confirm`
- **THEN** it is refused with 400 and nothing is sent

#### Scenario: Done
- **GIVEN** a linked task with a main session and no work in progress
- **WHEN** the owner marks it Done and confirms Run
- **THEN** the run starts with the task still marked Done, while an archived task cannot run

### Requirement: CON-583 One press is one run
A press SHALL start at most one run, also when its request is sent again, comes from two devices at once, or the console restarts. A task SHALL have at most one run that is not over. A message whose delivery is not known SHALL never be sent again by itself.

#### Scenario: Eight at once
- **WHEN** eight devices press Run on one task at the same time
- **THEN** one run is made, seven get 409, and the main session gets the task once

#### Scenario: The same press again
- **WHEN** the same press is sent twice
- **THEN** both answers name the same run

### Requirement: CON-584 Runs of a project wait in line
A project SHALL do one task at a time, in the order of the presses. A run SHALL be `queued` until the project's main session is free and no earlier run of the project is open, and SHALL say why it waits. It SHALL start by itself, also after a restart. The owner SHALL be able to take a queued run out of the line: the task is then a draft again.

#### Scenario: Second task
- **GIVEN** a task of `work` that runs
- **WHEN** the owner runs a second one of `work`
- **THEN** it is `queued` with one task ahead, and starts when the first is over

#### Scenario: Take it out
- **GIVEN** a queued task
- **WHEN** the owner takes it out
- **THEN** it can be edited, and is never sent

### Requirement: CON-585 The main session does it, through threads
A run SHALL send the task once to the existing main session of its project: its title, its description and its files, each once, in that chat, marked as a task of the list. The main session SHALL hand the work to real threads of the project (CON-122). The console SHALL link to the run the threads that name it or are made in the turn that starts it, and no other thread.

#### Scenario: Handed over
- **GIVEN** a task with a file, linked to `work`
- **WHEN** it runs
- **THEN** the main session of `work` gets the title, the description and a path it can read the file from
- **AND** the thread it makes is a thread of that session and is listed in the run

#### Scenario: Only a title
- **WHEN** a task without a description runs
- **THEN** the main session gets the title once, and is told that there is no description

### Requirement: CON-586 A task at work is locked
While a run of a task is queued, running or has a question, the server SHALL refuse every change of its title, description, status, files and project, a rewrite, another run and its removal, with 409 `locked`. The page SHALL show them read-only, turn the microphone off, say why, and have the way to the chat. Before and after it the owner SHALL change all of them, also on a done task.

#### Scenario: Every door
- **GIVEN** a task that is queued, running or has a question
- **WHEN** each changing endpoint is called with the right `rev`
- **THEN** each answers 409 `locked`, and the task is the same as before

#### Scenario: A run starts while the owner speaks
- **GIVEN** a task whose description the owner dictates
- **WHEN** a run of it starts
- **THEN** the microphone stops and is off, the words so far stay, and no later word comes into the description

#### Scenario: Done
- **GIVEN** a task whose run finished
- **WHEN** the owner changes its title, its description and its status
- **THEN** each change is kept, and the result of the run stays

### Requirement: CON-587 Running and questions are shown as they are
A task SHALL be `running` from the moment its message is sent until the run is over, also while a linked thread waits for a place, an account's reset or CI. When the main session or a linked thread asks the owner something or waits for a permission, the task SHALL be `question`, with the words and the chat to answer in. It SHALL be `running` again after the answer.

#### Scenario: A question
- **GIVEN** a running task
- **WHEN** its main session asks "Which colour?"
- **THEN** the task is `question` with those words and that session
- **AND** after the owner's answer in that chat it goes on

### Requirement: CON-588 Done means done
A run SHALL become `done` only when its main session says this run is done, at least one thread is linked, and the last task of every linked thread is done (CON-478). Words without the marker, the marker of another run or session, a done thread alone, or a done said while a linked thread works SHALL not count. (The owner's own tick: CON-596.)

#### Scenario: All of it
- **GIVEN** a run with one done thread
- **WHEN** the main session says the run is done
- **THEN** the run is `done` and the owner's status is unchanged

#### Scenario: Said while a thread works
- **GIVEN** a main session that hands out a first part and says done in the same answer
- **WHEN** the first thread is done and the main session hands out a second part
- **THEN** the task is still `running`, and is `done` only when the main session says so after the second thread

#### Scenario: Too early
- **GIVEN** a run whose thread failed, or that has no thread
- **WHEN** the main session says done, and says it again when asked
- **THEN** the task is `failed` and not `done`

#### Scenario: No clear end
- **WHEN** done is said too early, or nothing works and there is no word about the run
- **THEN** the console SHALL ask once, then end the run as `failed` with `unclear`

### Requirement: CON-589 What did not finish says so
A run that failed, was stopped or cancelled, or was cut off by a restart SHALL make the task `failed` with a reason and never `done`. A failed task SHALL keep everything, be editable, and run again as a new run after a new confirmation. Nothing SHALL run it again by itself. News of an older run SHALL not change the task. A new run SHALL be refused while a thread of an older run still works.

#### Scenario: Killed in the middle
- **GIVEN** a running task
- **WHEN** the console is killed and starts again
- **THEN** the task is `failed` with `interrupted`, and its message was sent once

#### Scenario: Stopped by the owner
- **WHEN** the owner stops the main session's turn with no thread at work
- **THEN** the task is `failed` with `stopped`, and can be edited and run again

### Requirement: CON-590 The result stays, read-only
A run SHALL keep its result: the main session's last words about it (`task_result_max`, 20000 characters), its times, its threads with their state, and their pull requests. It SHALL be readable after the task is archived or its sessions are gone, and have buttons to the main session and to each thread that still exist. No endpoint SHALL change it.

#### Scenario: Look later
- **GIVEN** a done task
- **WHEN** the console restarts and the owner opens the task
- **THEN** the result, the time and the threads are there, and a thread opens in its project

### Requirement: CON-591 Only the owner archives and removes
A done task SHALL stay in the list until the owner archives it. Nothing SHALL archive, remove or reopen it by itself. Archive SHALL be available for any unlocked task. The task shows under Archive and returns to the list when the owner chooses a manual status. Every task that is not at work SHALL be deletable, after a question. Deleting SHALL leave the chats and threads of its runs alone.

#### Scenario: Done and kept
- **WHEN** a task is done and the console restarts
- **THEN** it is in the list, not archived

#### Scenario: Not done
- **WHEN** the owner selects Archive on an idle task in progress
- **THEN** it appears under Archive with its history intact

#### Scenario: Locked
- **WHEN** archiving or deleting a task at work or being rewritten is asked for
- **THEN** it is refused with 409

#### Scenario: Back from the archive
- **GIVEN** an archived task
- **WHEN** the owner sets it to To do
- **THEN** it is in the list again

### Requirement: CON-592 The list is a todo list
The list SHALL have one row per task: a check box with the task's name, then its title and a native status picker without an arrow. Pressing the check box SHALL set Done, or To do again, at once, keep the list and the row where they are, and never open the task; pressing the title SHALL open it. The tasks that are not done SHALL come first, newest first, then the done ones, ticked and muted. The check box of a task at work SHALL be off and say why.

#### Scenario: One of each
- **GIVEN** a task to do, a queued, a running, an asking, a failed and a done task
- **WHEN** the owner opens Tasks
- **THEN** each has its status and any active run or failure has a separate word and icon, with only the manually done one ticked and last

#### Scenario: Tick
- **GIVEN** two tasks in the list
- **WHEN** the owner presses the circle of the first
- **THEN** it is ticked and muted in its place, the list still shows, and nothing opened
- **AND** pressing it again makes it to do

#### Scenario: Refused
- **WHEN** the console does not take the tick
- **THEN** the circle goes back and the page says so

#### Scenario: Small details
- **WHEN** a task has any of the state of a run, a project or files
- **THEN** its row SHALL show only those, the state as a word with an icon and the files as their number

#### Scenario: Search and filters
- **WHEN** the owner looks for a task
- **THEN** the list SHALL have a search in titles and descriptions and the filters All, To do, In progress and Done, and Archive when something is archived

#### Scenario: Empty
- **WHEN** there is no task
- **THEN** the list SHALL say what it is for and keep the bottom composer available

### Requirement: CON-593 The task page has a title, a description and a status
The task list and details SHALL use one console composer at the bottom above navigation, with attachments and dictation and no model or chat tools. On the list + SHALL add a title and optional files in place. Details SHALL show a title and a single description as text, and pressing one SHALL load its words into the composer. The page SHALL show a project picker, one Rewrite or Undo icon and a menu with Run and Delete, which both ask first.

#### Scenario: Edit in the composer
- **WHEN** the owner presses the title, the whole description or its top corner pencil
- **THEN** the composer has those words, says which field is edited, and has a cross to cancel and a check to save

#### Scenario: Successive titles
- **WHEN** the owner adds twenty titles in sequence
- **THEN** twenty separate tasks appear exactly once, with focus in the composer on the list after each add

#### Scenario: Title only
- **WHEN** the owner types a title in the list and presses +
- **THEN** one task appears with that title and an empty description

#### Scenario: New task
- **WHEN** the owner attaches photos and files and adds a title
- **THEN** the files belong only to that task and the list stays open for the next title

#### Scenario: No title
- **WHEN** the owner enters only spaces
- **THEN** the add button is disabled and no task is sent

#### Scenario: Not added yet
- **WHEN** the owner leaves the list with a title and uploaded files and comes back
- **THEN** the title and files are still in the composer

#### Scenario: Dictate
- **WHEN** the owner presses the microphone and speaks a title
- **THEN** the words appear live in the list composer

#### Scenario: No connection
- **WHEN** an add loses its reply and the owner retries
- **THEN** the title and attachments survive until acknowledged and the same request makes only one task

#### Scenario: Edit and cancel
- **WHEN** the owner taps the title, types a change and cancels
- **THEN** the displayed title stays unchanged and no edit was sent

#### Scenario: Empty description
- **WHEN** the owner taps the empty description and dictates words
- **THEN** the words appear live in the bottom composer and the check saves the single description

#### Scenario: First project
- **WHEN** the owner chooses the first project on a task without one
- **THEN** that task alone is linked to it

#### Scenario: Photos and long file names
- **WHEN** a task has several photos and files
- **THEN** a grid of photos and a list of files fit the page, long names are shortened visually and each item opens with download, share where supported and confirmed removal

### Requirement: CON-594 Tasks are the owner's
Every endpoint of the tasks SHALL be behind the console's lock, and every change SHALL need the page's own origin and CSRF token. The AI Gateway's port SHALL not have them. The audit log SHALL have the action and the task's id, never its words or file names.

#### Scenario: No way in
- **WHEN** each endpoint is called without the cookie, with a foreign origin, without the CSRF token, or on the gateway's port
- **THEN** each is refused and nothing changes

### Requirement: CON-595 Tasks work for everyone
The list, the page of a task and the run sheet SHALL work at 320px, on a phone in portrait and landscape and on a computer, in Persian (right to left) and English, in both themes, with a keyboard and a screen reader: names on every control, a visible focus, a dialog that keeps the focus and gives it back, Escape to cancel, and a change of state that is said once.

#### Scenario: Keyboard only
- **WHEN** the owner opens a task, presses Run, then Escape
- **THEN** nothing runs, and the focus is on the Run button again

#### Scenario: Phone keyboard
- **WHEN** the keyboard shortens the screen while editing or adding
- **THEN** the writing line and action stay in view above navigation and the content scrolls separately

### Requirement: CON-596 The owner sets the status
The owner SHALL be able to choose To do, In progress, Done, Cancelled or Archive on both screens using a native picker. Archive SHALL keep the manual status underneath (CON-591). A status change SHALL never start or stop work. The server SHALL keep the owner's status independent of a run's state, including after success, failure and withdrawal. Real work and rewrites SHALL still lock changes. Existing tasks SHALL retain their displayed status on upgrade.

#### Scenario: Both ways
- **GIVEN** a task that is to do
- **WHEN** the owner chooses In progress, Done, Cancelled and then To do
- **THEN** each is there on every device and after a restart, and no engine was started

#### Scenario: Two devices
- **GIVEN** a phone and a computer that show the same task
- **WHEN** both set a status at the same time
- **THEN** one succeeds, and the other gets 409 `changed` with the status that won

#### Scenario: A run
- **WHEN** a task marked To do runs and finishes
- **THEN** the task stays To do, locked during the run, with its result and thread links available afterwards

### Requirement: CON-597 An older task opens with all its words
A task that an older console kept as several notes SHALL show them as one description, in their order, with all its files. When its title was made from its first line, that line SHALL be left out of the description only when the title holds the whole line. Opening a task SHALL change nothing in the store, and an older console SHALL still start on the store and find the words of each task.

#### Scenario: Several notes
- **GIVEN** a task of the older console with the notes "Fix the login" and "and its test", a file in each, and the title of its first line
- **WHEN** the owner opens it
- **THEN** its title is "Fix the login", its description is "and its test", and it has both files

#### Scenario: A long first line
- **GIVEN** an older task whose title is only the start of its first line
- **WHEN** the owner opens it
- **THEN** the description has the whole line

#### Scenario: A ready prompt
- **GIVEN** an older task whose ready prompt was in use, with one note added after it
- **WHEN** the owner opens it
- **THEN** its description is the prompt and that note, and Undo brings back the notes the prompt was made from

### Requirement: CON-598 An edit saves by itself and is never lost
The page SHALL save an edit locally as the owner types. The check SHALL commit the title or description to the console and the cross SHALL cancel the edit. The page SHALL save project, status and attachment changes without sending unconfirmed words. It SHALL keep separate drafts across navigation and reloads, retain unacknowledged changes, and never overwrite a conflicting description without asking.

#### Scenario: Reload
- **WHEN** the owner edits a description and reloads before pressing the check
- **THEN** the draft is still there and no new words were sent

#### Scenario: No connection
- **WHEN** a save fails
- **THEN** the page says so and keeps the words to retry when connected

#### Scenario: Changed on two devices
- **GIVEN** a description typed on the phone that is not saved yet
- **WHEN** the computer saved another one
- **THEN** the phone shows its own words and asks before replacing either text

#### Scenario: Work starts while editing
- **WHEN** a real run starts before the edit is saved
- **THEN** the draft waits on the device until the lock clears

### Requirement: CON-600 A chat opens at its last message
A chat SHALL open with only its newest part: about `history_messages` (20) messages of the owner and the assistant with the tool cards, results and notices between them, and at most about `history_items` (200) items. It SHALL stand at the last message and stay there while late parts come in, until the reader scrolls up. This SHALL be the same for main chats, threads, general and API chats. It is display only: no transcript changes, and an engine gets the same context as before.

#### Scenario: A long chat
- **GIVEN** a chat with hundreds of messages
- **WHEN** the owner opens it and its answer is slow
- **THEN** the last message is at the end of the view, and about 20 messages were loaded

#### Scenario: One turn with many steps
- **GIVEN** a last turn with a thousand tool steps
- **WHEN** the owner opens the chat
- **THEN** about 200 items are loaded, with the newest step

### Requirement: CON-601 Older pages join without a gap
`GET /api/history` SHALL give a cursor `older` while the chat has more, and `before=<older>` SHALL give the page that ends where that one began. All pages together SHALL be the full conversation: nothing doubled, missing or out of order. A session outside the allowed folders SHALL be 403, a malformed or foreign cursor 400, and a cursor whose file changed under it 409.

#### Scenario: All pages
- **WHEN** a page asks page after page until `older` is gone
- **THEN** the joined items are the whole conversation in its order

#### Scenario: Everything a chat can hold
- **GIVEN** a chat with a clear (CON-272), carried parents (CON-101), moves (CON-420) or turns on both engines (CON-313)
- **WHEN** its pages are joined
- **THEN** they are the same items as the full history

#### Scenario: Messages arrive meanwhile
- **GIVEN** a first page
- **WHEN** ten messages are added and the older page is asked for
- **THEN** it ends right before the first page

#### Scenario: Not allowed
- **WHEN** `before` comes with a session outside the folders, with words that are no cursor, or with another session's cursor
- **THEN** the answers are 403, 400 and 400, with no item

### Requirement: CON-602 Opening reads only the end of the transcript
The console SHALL read a page from the end of the transcript and SHALL stop when it is full or `history_read_mb` (16) is read; a page SHALL cost about the same in a 1 MB and a 200 MB transcript, also right after a start of the console. A character at a block's edge, a last line still being written and a very long line SHALL do no harm.

#### Scenario: A big transcript
- **GIVEN** a console that just started and a transcript of 200 MB
- **WHEN** its chat is opened
- **THEN** the console reads less than 8 MB for it

### Requirement: CON-603 Older messages load on scrolling up
Near the top of the list the next older page SHALL load by itself and go in above. The line being read SHALL not move, also in a browser without scroll anchoring. One small quiet line at the top SHALL say that older messages load; a failed load SHALL say so with "Try again"; at the start of the chat both SHALL be gone. One page SHALL load at a time, each once.

#### Scenario: Read back to the start
- **WHEN** the owner scrolls up through several pages, on a phone or a computer
- **THEN** the message at the top of the view keeps its place at each load, and at the start every message is there once and in order

#### Scenario: A message arrives meanwhile
- **WHEN** new messages of a running answer arrive while an older page loads
- **THEN** both are in their place and the line being read did not move

#### Scenario: The load fails
- **WHEN** an older page cannot be loaded
- **THEN** the top line says so, and "Try again" loads it

### Requirement: CON-604 Only the newest opening draws
When a chat is opened again, or another one is opened, before the first answer came, the late answer SHALL be dropped. A chat that is drawn again SHALL change in one step. A place held during a running answer (CON-441) SHALL be kept, and older pages loaded when it is on one of them.

#### Scenario: Two taps
- **WHEN** the owner taps a slow chat twice
- **THEN** every message is there once

#### Scenario: Another chat
- **WHEN** the owner opens chat A and then chat B, and A's answer comes last
- **THEN** only B's messages show

### Requirement: CON-605 A chat that comes back shows its last message
After a break of the connection the missed events SHALL come in as one update, and the chat SHALL stand at its last message; so SHALL a chat whose page or app comes back to the screen. Only a reader who holds a place in an answer that still runs (CON-441) SHALL keep it. The stream's `hello` SHALL say with `back` how many kept events follow it, and those SHALL come before any newer one.

#### Scenario: Many missed events
- **GIVEN** a chat whose line broke
- **WHEN** it joins again and 60 missed events come one after the other
- **THEN** the list changes once, and the last message is at the end of the view

#### Scenario: Reading during an answer
- **GIVEN** the owner reads higher up while the answer runs
- **WHEN** the line breaks and joins again
- **THEN** what they read stays on its place

### Requirement: CON-620 A turn the network cut is no failure
When Claude or Codex ends a turn of a thread's task because its connection was lost, while a connection of the console is on,
the task SHALL go back to the queue and go on after `resume_backoff` seconds (doubled each time, at most 15 minutes). Any other
end SHALL be judged as before. After `resume_tries` cuts in a row with no loss of the connection seen between them it SHALL fail.

#### Scenario: Ends that are judged as before
- **WHEN** a turn ends on a usage limit, a refused sign-in, an error status, a stop, a question or a wait for work outside, or the
  connection or the project's automatic resume is off
- **THEN** nothing of this rule applies

#### Scenario: Cut in the middle
- **GIVEN** a worker in a turn
- **WHEN** the tunnel breaks and Claude says "Connection lost mid-response"
- **THEN** its task is queued, not failed, and the main session is not told of a failure

#### Scenario: The server's own error
- **WHEN** Claude ends with "API Error: 500"
- **THEN** the thread fails as before

#### Scenario: Not the connection
- **WHEN** the same task is cut `resume_tries` times while every check passes
- **THEN** it fails, and the main session hears it once

### Requirement: CON-621 Cut work goes on once
When the connection is back, the console SHALL send each cut task once to its own session, told to check what was already done,
by the queue's own order and places. It SHALL be kept over a restart of the console. Work that was cancelled, stopped or closed meanwhile
SHALL NOT go on. Work that ends at the same moment SHALL each be told to the main session, also when its chat is closed: all who
open one session at once get the same chat.

#### Scenario: Three workers and a restart
- **GIVEN** three cut workers, `thread_max` 2, and a restart of the console in the outage
- **WHEN** the connection is back
- **THEN** each goes on once, at most two at a time, and the main session hears each end once

#### Scenario: Two end together
- **GIVEN** a main session whose chat is closed
- **WHEN** two threads end at the same moment
- **THEN** one chat of it opens, and it hears both

#### Scenario: It comes and goes
- **WHEN** the connection is lost again each time the task goes on
- **THEN** each try waits for a passed check, and the task is never given up

### Requirement: CON-622 No online work on a lost connection
While a connection is on, a task that needs the network SHALL start only after a check passed since the connection was started
or lost; until then it SHALL wait in the queue and take no place. A task on a local model SHALL NOT wait. A task
that a lost connection cut SHALL go on only through a connection that passed a check, never direct, also after Stop.

#### Scenario: A new task in an outage
- **WHEN** the main session gives a task while the route is Retrying
- **THEN** it waits, and it starts when a check passes

#### Scenario: Stop in an outage
- **WHEN** the owner stops the connection while a cut task waits
- **THEN** the connection stays off, and the task waits until one is on and passed a check

### Requirement: CON-623 The main session goes on after an outage
When the network cuts a turn of a project's main session, with automatic resume and a connection on, the console SHALL keep that in the
store and, after the connection is back, tell the session once to go on, with the queue. A turn of it that ends otherwise SHALL
clear it. It SHALL NOT count as a usage limit.

#### Scenario: The connection is back
- **GIVEN** a main session whose turn was cut, and a restart of the console
- **WHEN** a check passes
- **THEN** it hears once that the connection is back

### Requirement: CON-615 A main chat takes messages while Codex answers
In a main chat on Codex a message sent during an answer SHALL be taken at once and never cut the answer. When the answer ends,
also by Stop or an error, the next waiting message SHALL go, one per answer, in the order they were sent. A message whose photo
or file is gone SHALL be refused when it is sent. A message that is sent again with the same id SHALL be taken once.

#### Scenario: In order
- **GIVEN** Codex answers in a main chat
- **WHEN** the owner sends three messages, one with a photo and a file
- **THEN** each goes after the answer before it, in that order, with its photo and file

#### Scenario: Stop
- **GIVEN** an answer that runs and one waiting message
- **WHEN** the owner presses Stop
- **THEN** only the answer ends, and the waiting message goes at once

### Requirement: CON-616 Waiting messages survive a restart
The messages that wait in a main chat on Codex SHALL be kept with their photos and files when the console stops. After the start
they SHALL go by themselves, in order, each once, with no page open; at a usage limit they SHALL wait for its reset.

#### Scenario: A restart during an answer
- **GIVEN** two waiting messages, the first with a photo and a file
- **WHEN** the console restarts
- **THEN** both go in order in the same session, the first with its photo and file, and a second restart sends nothing again

### Requirement: CON-617 A waiting message says what it waits for
Waiting messages SHALL stay at the end of the chat, in order, below everything the running answer adds. Each SHALL say "Queued ·
sends after this answer" / «در صف · پس از این پاسخ ارسال می‌شود», or at a limit "Queued · sends when the account has room" /
«در صف · وقتی حساب جا داشته باشد فرستاده می‌شود», and SHALL follow a change of the reason. When one goes, its label SHALL leave
and it SHALL get its heading and hour.

#### Scenario: The answer goes on
- **GIVEN** two waiting messages
- **WHEN** Codex runs a command and writes a text
- **THEN** both show above the two messages

#### Scenario: The next one goes
- **WHEN** the answer ends
- **THEN** the first message has its heading and no label, what Codex does for it comes under it, and the second one still waits below

#### Scenario: The limit
- **GIVEN** a message that waits for the answer
- **WHEN** that answer ends on a usage limit with a known reset
- **THEN** its label says that it waits for room on the account, and it goes at the reset

### Requirement: CON-606 The caret lands where the message box is tapped
A tap, a click or a selecting drag in the chat's message box SHALL end at the nearest place of the line under it, whatever the language of the page, of that line and of the lines before it; past a line's end that is the line's end. The console SHALL never set the caret or the selection after a tap, and a tap SHALL not move the words on the screen.

#### Scenario: A Persian line after an English one
- **GIVEN** a message of an English line and a Persian line, on a phone
- **WHEN** the owner taps past the end of the Persian line and types a letter
- **THEN** the letter is at the end of the Persian line

#### Scenario: An English line after a Persian one
- **GIVEN** a message of a Persian line and an English line
- **WHEN** the owner taps past the end of the English line and types a letter
- **THEN** the letter is at the end of the English line

#### Scenario: A long line
- **GIVEN** a long Persian line after an English one, that the box wrapped into several
- **WHEN** the owner taps past the end of one of them
- **THEN** the caret is at the end of that one, not at its start

#### Scenario: The middle of a line
- **WHEN** the owner taps inside a line
- **THEN** the caret is at that place, not at an end of the line or of the text

### Requirement: CON-624 The main chat shows at once on the way back from its thread
While a thread is open in the place of its main chat, the page SHALL keep the main chat's messages in its memory, and only there.
On the way back they SHALL show at once, at the last message, before the history answers. Text not sent yet SHALL stay. Sign out,
the end of the sign-in (CON-474) and a history that is refused SHALL remove what is kept.

#### Scenario: A slow history
- **GIVEN** a main chat and one of its threads open in its place, on a phone or a computer
- **WHEN** the owner goes back and the history takes seconds
- **THEN** the last message is in view before the answer comes, and the list is never empty

#### Scenario: Signed out
- **WHEN** the sign-in ends while the thread is open
- **THEN** the page holds no message of the main chat any more

### Requirement: CON-625 The kept messages are read again behind the reader
The history of a main chat that shows again (CON-624) SHALL take the place of the kept messages in one step, with what was said
meanwhile, also after a move to another account (CON-137), each message once. A reader who scrolled up SHALL keep the line they
read. Older pages SHALL load as before (CON-603). A history that fails SHALL be asked again, with the kept messages still there.

#### Scenario: New messages
- **GIVEN** three messages said while the thread was open
- **WHEN** the history answers
- **THEN** they are there once, the last one is in view, and no frame was without messages

#### Scenario: Reading meanwhile
- **WHEN** the owner scrolls up before the history answers
- **THEN** the line they read stays on its place when it does

#### Scenario: Moved meanwhile
- **GIVEN** the main chat moved to another account while the thread was open
- **WHEN** the owner goes back
- **THEN** the newest messages show as soon as the history answers, and the page keeps the new id

### Requirement: CON-626 The app opens from the device
After one good visit every start SHALL show the app's page from the device at once, whatever the line does. What is kept SHALL be the page with all files it needs, checked by SHA-256 and of one build, and SHALL replace the set in use only when it is complete. After each start the service worker SHALL bring a newer build in the background, for the next start. It SHALL keep nothing private and no answer that is not the app's page.

#### Scenario: A line that hangs, or none
- **GIVEN** one good visit
- **WHEN** the app is opened while no request gets an answer, or every request fails
- **THEN** its page shows at once

#### Scenario: A new build
- **WHEN** the console has a new build
- **THEN** it comes in the background, only the files that changed are fetched, and the next start uses it

#### Scenario: The build changes half way
- **WHEN** the console is updated, or the line is lost, while a new build is coming
- **THEN** the next start uses the old set, whole, and a later check goes on

#### Scenario: Two consoles on one host
- **WHEN** two consoles are used under two paths of one host
- **THEN** each keeps its own set

#### Scenario: Nothing private
- **WHEN** what the app keeps is read
- **THEN** it has no chat, project name, token or csrf value

### Requirement: CON-627 A start waits for the connection
When the console does not answer at the start, the page SHALL stay, say "Waiting for the connection" in its banner, and ask again by itself: after growing pauses, and at once when the line or the owner is back. Then the start SHALL go on with no reload, in the view of the address, or in the tab pressed meanwhile. A message SHALL stay in the box until then.

#### Scenario: The line comes back
- **GIVEN** the app was opened with no connection at `#sessions`
- **WHEN** the connection is back
- **THEN** the sessions show, the banner is gone, and the page was not loaded again

### Requirement: CON-628 The sign-in works with a kept page
Each start from the device SHALL renew the console's cookie, and SHALL get no data without a valid sign-in. An ended sign-in SHALL lead to the passkey page once and back to the same view (CON-474). Where the console itself must answer (CON-476), the page SHALL be loaded from it and never from the device, with no loop.

#### Scenario: The passkey session is over
- **WHEN** the app is opened from the device at `#settings/general` after the session ended
- **THEN** it goes to the passkey page once, and after it Settings, General is open

#### Scenario: Only the console's cookie is over
- **WHEN** the app is opened from the device
- **THEN** it works, with a new cookie and no passkey

#### Scenario: With no Dalan
- **GIVEN** a local console whose cookie is over
- **WHEN** the app is opened from the device
- **THEN** the console's own words show how to log in, and the page is not loaded again and again

### Requirement: CON-629 The page's files are small on the line
The page and its text files SHALL be sent compressed with gzip to a browser that takes it. Each static file SHALL have an `ETag`, and a browser that has it SHALL get 304 with no body. `static/files.json` SHALL name the files of a build with their size and SHA-256. None of this SHALL answer a request the lock refuses.

#### Scenario: First visit
- **WHEN** a browser that takes gzip loads the page
- **THEN** its text files take less than a third of their size

#### Scenario: No way around the lock
- **WHEN** a request with the right `If-None-Match` has no valid proof
- **THEN** it gets 401, never 304
