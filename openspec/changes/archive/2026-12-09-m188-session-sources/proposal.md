# m188: sessions by the app that made them, and their usage

## Why
Owner (2026-12-09): the Sessions home mixes every session the console did not make in one "Other sessions" group (for
example many "Unattended MR 8294 review" sessions of ArcaneBot). They should be grouped by the app that started them,
and every section should fold. A session made elsewhere should show the same time and token line as a console one, and
Token history should split the tokens by app, so the owner can compare how much each app burns.

## What we found (signals on this PC)
- Every transcript line has `entrypoint`: `cli` (Claude Code in a terminal), `claude-desktop` or `local-agent`
  (Claude Desktop), `claude-vscode` (VS Code), and `sdk-cli` for every headless `claude -p` (the console, ArcaneBot,
  any script): the transcript alone cannot tell them apart.
- Every running `claude` writes `~/.claude/sessions/<pid>.json` with its `sessionId`, also under `-p`. Its parent
  processes name the app (ArcaneBot: `python3 ~/.local/bin/arcane-bot` → `bash bin/code-review` → `timeout` → `claude`).
- Codex writes `originator` in `session_meta` (`codex-tui`, `codex_cli_rs`, `codex_exec`, `codex_vscode`).
- Token history (CON-73) already reads every transcript on the PC once, so external sessions are counted already and
  nothing is counted twice; only the split by app is new.

## What changes
- CON-128 (new): a session's source app: Console (made here, CON-110), else the app seen above its `claude` while it ran
  (recorded once, `session_sources` in the store), else from `entrypoint` (Claude Code, Claude Desktop, VS Code; Codex
  CLI from `originator`), else Others. `/api/sessions` gives `source`.
- CON-129 (new): the Sessions home keeps Waiting and Active; the other sessions the console made are "Console
  sessions"; every other session is in a section named after its app ("Others" last); out of access stays last. Every
  section header is a button with a chevron and `aria-expanded`; folding is kept in this browser.
- CON-130 (new): opening any session shows, after each finished turn, the same line as a live turn: time, tokens and
  cost when Claude Code wrote one (`cost-state`); the live line shows tokens too.
- CON-131 (new): Token history gives each source's share (`sources`) and takes `source=` to count one app only; the page
  has a source picker and a "By app" list.

## Not changing
- No new setting, nothing new stored but the source of a session seen running. Token history stays tokens only.
- A session that ended before the console saw it running and has no telling `entrypoint` stays in Others.
