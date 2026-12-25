## ADDED Requirements

### Requirement: CON-128 The app that made a session
The console SHALL give every listed session a `source`: `console` when this console made it (CON-110); else `app:<Name>` when it saw the session's `claude` running under another program, recorded once; else from the transcript's `entrypoint` (`cli`, `desktop`, `vscode`) or Codex's `originator` (`codex`, `vscode`); else `other`. A source SHALL never be guessed from the title, folder or prompt.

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
- **WHEN** the console starts a session
- **THEN** its source is `console`, whatever ran it

### Requirement: CON-129 Sessions grouped by app, every section folds
The Sessions tab SHALL show Waiting for you, Active sessions, Console sessions (the other sessions the console made), one section per other source app (most sessions first), Others, and Out of access. Each section's head SHALL be a button (title, count, chevron, `aria-expanded`) that folds or opens it; the choice SHALL be kept in this browser. The home's sections fold the same way, and heads follow CON-127.

#### Scenario: Names
- **WHEN** a section of a known source shows
- **THEN** a section is named Claude Code, Claude Desktop, VS Code, Codex CLI or the app's own name, with its count in page digits

#### Scenario: ArcaneBot's sessions
- **GIVEN** three sessions made by ArcaneBot, one console session and one of unknown origin
- **WHEN** the owner opens the Sessions tab
- **THEN** there is a section "ArcaneBot (3)", a "Console sessions (1)" and an "Others (1)" last

#### Scenario: Fold
- **WHEN** the owner presses the head of "ArcaneBot"
- **THEN** its cards hide, the head says `aria-expanded="false"`, and after a reload it is still folded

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
