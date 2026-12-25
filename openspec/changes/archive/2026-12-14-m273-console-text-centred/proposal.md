## Why
On a real iPhone (2.134.0, home-screen app) the words of the Device type select (Settings › Devices › Add a device)
sit at the top of its box while its arrow is in the middle. WebKit draws the words of an `appearance: none` select at
the top of its content box and ignores `line-height` there; the console's fields have `padding-block: 0` and a
`min-height`, so the extra height goes under the words. The owner sees the same in other controls and wants the
browser test to measure it.

## What Changes
- CON-253 (new): the words of every console control with text (select, button, chip, badge, pill, tab, row, account
  and model chip) sit in the middle of its box, top to bottom, within 1 px, both languages, a phone and a computer.
- A single-line select gets an even `padding-block` from its height and line (`--select-h`), so WebKit's words are
  centred; a select of another height sets `--select-h`.
- The browser test measures every console page and an open chat: text nodes by their Range rects; a select by where
  WebKit draws its words (under its top border and padding, one line high). A check proves it names a bad one.

## Impact
- `agent/Dalan.Agent/Console/web/app.css`, `tests/client-e2e/alignment.spec.ts`, `docs/CONSOLE-UI.md`.
