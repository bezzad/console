## ADDED Requirements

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
its last output lines on failure. The Plugins row SHALL show how many are missing. Nothing installs without a click.

#### Scenario: Missing plugin
- **GIVEN** RTK is not on the PC
- **WHEN** the owner opens Settings
- **THEN** the Plugins row shows 1 missing, and its page shows RTK with Install
- **WHEN** the owner taps Install and the installer ends well
- **THEN** RTK shows as installed

### Requirement: CON-103 A project turns on OpenSpec and RTK with one button
Each project in Settings → Projects SHALL have an OpenSpec button that runs `openspec init --tools claude` in its first
folder, and an RTK button that runs `rtk init` there. A button SHALL show "On" when the folder already has it
(`openspec/`, or RTK in its CLAUDE.md), and the failure's last output lines when the command fails.

#### Scenario: Spec-driven project
- **GIVEN** project x whose folder has no `openspec/`
- **WHEN** the owner taps OpenSpec on x
- **THEN** `openspec init --tools claude` runs in its first folder and the button shows "On"
