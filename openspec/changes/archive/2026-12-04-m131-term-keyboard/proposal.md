# m131: the terminal keys stay above the phone keyboard

## Why
Owner (2026-12-04), on an iPhone: in the Terminal tab the phone keyboard covered the key bar (Esc, Tab, arrows), so the
keys could not be used while typing. The Shell bar on top (title, `bash · owner`, a refresh button) and the empty band under
the keys took room for nothing.

## What changes
- CON-49: while the phone keyboard is open, the console takes only the part of the screen the keyboard leaves
  (`visualViewport`), so the terminal's key bar (and the chat's message box) sit right on the keyboard; the bottom tabs step
  aside until it closes.
- The Shell bar is gone; Reconnect is a key of the key bar (top right, above →). On a computer, where the key bar is
  hidden, only this key stays. No empty band under the keys.
- "Log in again" (CON-42) shows under the terminal, as the rule already says.

## Not changing
- No new setting.
