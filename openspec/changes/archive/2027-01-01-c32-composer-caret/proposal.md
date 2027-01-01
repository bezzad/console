# Proposal

## Why

On an iPhone a tap past the end of a line of the message box puts the caret at the start of that line. The box takes its direction from the first letter of the whole text (`dir="auto"`), and each line takes its own. When the two differ (a Persian line in a text that starts with an English word, or the other way round), WebKit answers a tap at the line's end with the line's start.

## What Changes

- Before the browser places the caret, the message box takes the direction of the line under the finger or the mouse. The browser then finds the right place by itself.
- The console never sets the caret, and what the box shows stays the same.

## Capabilities

### New Capabilities

None: the rule joins `console`.

### Modified Capabilities

- `console`: adds CON-606.

## Impact

- Touched: `chat.js`, and browser tests in Chromium and WebKit.
- No new setting, no change of the look, the server or the contract.
