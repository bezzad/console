# m286: Install Claude Code or Codex from the console

## Why
The owner (2026-12-14): a user who adds a Claude or Codex account on a PC without the program gets only an error. The
console should offer to install it with the official installer, so the program then updates itself.

## What changes
- CON-281: the console knows if Claude Code and Codex are on this PC (the same lookup as CON-81, CON-198), with their
  version: `GET /api/programs`, `dalan console programs`. The Accounts page lists each found one with its version.
- CON-282: when one is missing, a box says so, shows the exact line its official installer runs (Claude Code:
  `curl -fsSL https://claude.ai/install.sh | bash`; Codex: `curl -fsSL https://chatgpt.com/codex/install.sh | sh`), and
  has Install and the official download page. The home page shows it for Claude Code; the Accounts page and its add form
  for the picked one. The install runs only on Install, as the user, in the user's folder (`~/.local/bin`), never sudo.
- CON-283: when it cannot install (Windows, no curl) or the install fails (offline, permissions), one plain sentence says
  why, with the download page. An add form that waited for the program goes on by itself once it is found.
- CON-284: a found program has Update: `claude update` for Claude Code; Codex's installer again for Codex.

New settings: `claude_installer` (default `https://claude.ai/install.sh`) and `codex_installer` (default
`https://chatgpt.com/codex/install.sh`), set only on the PC with `dalan console installer claude|codex <url>` (https or
file). New: `POST /api/programs/install {id, update}`.
