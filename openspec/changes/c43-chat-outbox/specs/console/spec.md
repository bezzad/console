## RENAMED Requirements

- FROM: `### Requirement: CON-113 A sent message stays in the box until the console has it`
- TO: `### Requirement: CON-113 Send frees the box immediately`
- FROM: `### Requirement: CON-317 A message sent while Claude works, or before its ack, never goes missing`
- TO: `### Requirement: CON-317 Every owner message shows on return`
- FROM: `### Requirement: CON-492 A message sent again after "not sent" is the same message`
- TO: `### Requirement: CON-492 One delivery per message`

## MODIFIED Requirements

### Requirement: CON-61 A send waits for a dropped stream
The page SHALL check the chat connection when it becomes visible, comes online or receives pageshow. It SHALL
reconnect on a broken stream or after `send_wait` without acknowledgement, also when the stream looks open.
Retries SHALL use the same id, in order, with a bounded delay that backs off. Times and limits SHALL be settings.

#### Scenario: Send while reconnecting
- **WHEN** the owner sends while disconnected
- **THEN** it shows immediately and goes automatically when the connection returns

#### Scenario: Silent stream
- **GIVEN** a stream that looks open but drops every send
- **WHEN** the owner sends once or wakes the page
- **THEN** a fresh connection takes over without a second press

### Requirement: CON-113 Send frees the box immediately
For a main chat, thread or general chat, including the first message and during an answer on Claude or Codex,
Send SHALL immediately move the text, reply and ready attachments into one owner bubble at the end and free the
box and Send for another message, independently of Stop. Until taken, the bubble SHALL show the muted clock
line "Sending" / «در حال ارسال». The console SHALL acknowledge each id. On acceptance the line SHALL disappear
or become the queue line (CON-617). A refusal SHALL keep the bubble, reason and small Try again button.

#### Scenario: No ack at all
- **WHEN** a message gets no acknowledgement even on a fresh line
- **THEN** the bubble keeps its Sending line, retries slow down and the box remains free

#### Scenario: The stream is half dead
- **WHEN** the owner sends on an open stream that drops messages
- **THEN** the page reconnects after the configured wait and resends automatically with the original id

#### Scenario: The same message twice
- **WHEN** the same id arrives again after the chat closes or the console restarts
- **THEN** it gets another positive acknowledgement and the AI receives it once

#### Scenario: Slow acknowledgement
- **WHEN** the owner sends three messages during an answer and the first acknowledgement is delayed
- **THEN** after each press the message is visible, the box is empty and ready, and the messages go in order

#### Scenario: Refused
- **WHEN** a photo expired, the account is suspended or the chat ended
- **THEN** the bubble says Not sent with the reason and Try again, and the text stays

#### Scenario: Its photo is nowhere any more
- **WHEN** the owner presses Try again and neither the console nor the page has the photo
- **THEN** nothing goes without it, a toast says so, and the words come back to the box when that is empty

#### Scenario: The page closed before the ack
- **WHEN** the owner reopens the chat after a reload or closing the page
- **THEN** the messages return in order, each once, and outstanding sends resume

### Requirement: CON-273 A message waits for the summary
Messages sent while a chat is summarized SHALL wait in the console, appear as queued in order even on rejoin,
and go in order in the cleaned chat when the summary finishes. The composer SHALL stay free.

#### Scenario: A message while it runs
- **WHEN** the owner sends two messages during a summary and reloads
- **THEN** both are visible and each goes once under the summary

### Requirement: CON-317 Every owner message shows on return
On Claude and Codex, returning from projects, sessions or a thread SHALL show each owner message once without
another send. History and join together SHALL include accepted messages with their files, even before transcript
write, during an answer, at a limit, on queue release, after a move and after a restart. History SHALL report
which requested ids were taken. The page SHALL read the old single entry and new ordered entries under `unsent`,
keep outgoing messages in their own chat only and clear them on sign-out.

#### Scenario: Sent during an idle compact, back from a thread
- **WHEN** the owner sends a photo during compact and visits a thread before Claude writes it
- **THEN** the photo and text show once on return and once when read again later

#### Scenario: A message sent while Claude answers
- **WHEN** a taken message is missing from the transcript while the answer runs
- **THEN** the owner sees it once on return, and still once after it is written, including a Claude queued_command

#### Scenario: No ack before the thread opened
- **WHEN** the owner leaves before the acknowledgement and opens another chat
- **THEN** the message stays out of that chat and resumes under the same id on return unless already taken

#### Scenario: A queued message starts
- **WHEN** a message goes from waiting to sent and the page joins after the history sequence
- **THEN** it appears once without a queue label

### Requirement: CON-465 A message waits for its files
A message sent while one of its files is not up yet SHALL wait in the box, read-only, with a line that says it goes by itself
and Cancel. When the last file is up it SHALL leave the box immediately and go once with all its files (CON-113). It SHALL never go without a file the owner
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

### Requirement: CON-492 One delivery per message
The console SHALL take a message id once, also after reconnect, chat close or restart within `sends_kept`.
A lost acknowledgement SHALL cause automatic recovery with the same id. A definite refusal SHALL stop automatic
retries of that message. Try again SHALL retry the refused content once. A late acknowledgement or user event
SHALL reconcile only its own bubble and SHALL leave the current draft alone. Older pages' withdrawals SHALL
still prevent a delayed superseded id from being taken and keep an already taken one.

#### Scenario: It had arrived, only its ack was lost
- **WHEN** the connection returns after the console took a message but the page missed the acknowledgement
- **THEN** the AI receives it once, the chat shows it once and a newer draft remains intact

#### Scenario: The ack comes late
- **WHEN** an acknowledgement arrives after the owner has started typing
- **THEN** the waiting label goes and the next draft is unchanged

#### Scenario: Changed, and the first one never arrived
- **WHEN** an older page withdraws an unknown id with a changed message
- **THEN** only the new message reaches the AI, even if the old one arrives later

#### Scenario: Changed, and the first one had arrived
- **WHEN** an older page withdraws a taken id with a changed message
- **THEN** both messages remain, each once

#### Scenario: Try again
- **WHEN** the owner retries a refused message
- **THEN** the original text, reply and files go once and there is one bubble

#### Scenario: The same text twice on purpose
- **WHEN** the owner sends the same words twice
- **THEN** the AI receives two distinct messages

### Requirement: CON-499 The page shows a suspended account
The account card and the account sheet SHALL say "Suspended" in words, and the account SHALL NOT be pickable there until
it is resumed. The card SHALL have Suspend or Resume. A message typed for a suspended account SHALL show the refusal
and how to recover on its bubble (CON-113, CON-498).

#### Scenario: Suspend and resume on the card
- **GIVEN** Settings › AI accounts
- **WHEN** the owner presses Suspend on a card
- **THEN** the card says "Suspended", its default radio is off and the button says Resume
