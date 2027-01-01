## MODIFIED Requirements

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

## ADDED Requirements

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
