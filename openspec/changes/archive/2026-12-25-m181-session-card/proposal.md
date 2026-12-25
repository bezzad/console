# m181: the A3.1a session card

## Why
Owner (2026-12-08) approved the A3.1a session card: a card says at a glance who answers (provider, model, account of
that session), what waits (state, last activity), its pull requests and its project, without an extra row. Archive is
one action; an archived session returns by itself when the owner writes to it again.

## What changes
- CON-107: rows: title (one line); one state and an outlined time badge; provider, model and account of the session
  itself (unknown ones left out, no default account, no short id). The session list gets `provider`, `ai_model`,
  `ai_account`, `busy` and `origin`; the store keeps `session_models`, `session_origins` and `origin_since`.
- CON-108: a PR badge is its number and a line icon; icon and border share one token; the result is in a tooltip on
  hover, focus and tap; on a card it never opens the session. One component (`prPill`) for the card and the chat bar.
- CON-109: the project signs the far end of the last row, icon outermost, mirrored by language.
- CON-110: origin: a `--text` border for a session made outside Dalan, `--brand` ring for the open one, gray archived.
- CON-111: one action: Archive, or Delete once archived. The agent deletes only archived sessions (one or many).
- CON-112: an archived session leaves Archive only when the owner's own message to it is taken.
- CON-36, CON-37, CON-72 (the icon outermost on a card), CON-93 changed to match; CON-88 and CON-89 (m167, not archived yet) updated in place.
- `/#gallery` shows the card from the real renderer. Docs: `docs/CONSOLE-UI.md`, `docs/UI.md`.

## Not changing
- No new setting. The public site, `client/` and the shared `ui/` styles stay as they are.
- The API keeps `archived: false` and bulk `unarchive` for the CLI; the page no longer offers them.
