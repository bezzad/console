# m343 · Console: the message bar's buttons never touch

## Why
On a phone the buttons of the message bar (Compact, effort, model chip, Send) sit 1 to 5 px apart, so the owner hits Send
while reaching for the model. 

## What Changes
- CON-380: the bar's controls keep `--space-s` (8px) between them at every width, Send keeps `--space-m` (16px) from the
  model chip, Send is 40px, and a long model name is cut with "…" before any gap shrinks.

## Capabilities
### Modified Capabilities
- `console` adds CON-380.
