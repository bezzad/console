# m157: Console Settings as one list; System theme; Sign out

## Why
Owner (2026-12-07): ⚙︎ Settings grew to ten folding cards. Even closed, it is hard to find a setting. The Claude phone
app shows a clean list instead: accounts on top, groups of rows, the theme as three pictures, and Sign out at the end.
The console has no System theme and no way to sign out.

## What changes
- CON-78: ⚙︎ Settings is one list. On top the AI accounts (Claude, then Codex) with a tick on the default; a tap makes an
  account the default, `···` and "Add account" open the accounts page. Then the groups **AI** (Chat, Models, Token
  history, Memory, Projects), **App** (Language, the switches, Console, Log) and **Appearance**, then Sign out. A row
  with › opens its page (`#settings/<page>`) with a back button; switches and the language change in the list. The old
  cards are the pages, unchanged inside.
- CON-79: the theme is Light, Dark or System (follows the phone), three small pictures.
- CON-80: Sign out asks first, ends the console cookie (`POST /api/logout`, audited), clears this device (local
  settings, drafts, the app's cache), and ends the passkey login (`/.dalan/logout`) so the next visit asks for the
  passkey. Accounts and sessions stay on the PC.
- CON-47 and CON-67 now name the list, not the General and Console cards.
- `docs/CONSOLE.md`, `docs/CONSOLE-UI.md`, `docs/UI.md`; e2e in both languages and themes; console black-box test.

## Not changing
- No new server setting. The pages keep their contents and rules.
