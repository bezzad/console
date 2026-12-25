# m251: swipe right to go back on a phone

## Why
Owner (2026-12-13): on a phone, Back needs a press on the header's Back or a swipe that starts at the screen's edge. Like
the Claude mobile app, a swipe to the right anywhere on an empty place of the chat should go back, like a page flip.

## What changes
- CON-206 (new): on a phone, a swipe to the right that starts on an empty place (not a message, the message box, a
  control, a part that scrolls sideways, the terminal or selected text) does what Back does (`goBack()`): thread → main
  session → the list it was opened from (Projects or the chat list); settings page → settings list.
- Right in both languages: the owner asked for it, and a message's reply pull goes to the end side (left in Persian), so a
  right swipe never meets it.

## Not changing
- No new address or setting. The edge swipe (CON-154), the reply pull (CON-155), long press, sideways scroll and the
  terminal's own touch stay. Nothing on a computer.
