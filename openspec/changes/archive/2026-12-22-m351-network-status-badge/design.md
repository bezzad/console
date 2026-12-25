# Design

## Context
What the section held, and where each part goes:

| Part | New place |
|---|---|
| Active connection's name | its row, in the brand colour with "In use" |
| State pill (Off, Connecting, Connected with ms, No traffic, Retrying with attempt, Stopped, no answer) | the one badge in the page's head |
| Reason (no traffic, stopped) | a note in the active row |
| Reset | a button in the active row, before Stop |
| Stop | the active row, as before |

## Decisions
- The badge stands in the shared settings head and shows only on Network. It wraps under the title on a narrow phone, on the
  title's own edge. It is drawn again only when its words change, so a screen reader hears a change once.
- Terminal codes are cut where sing-box's text enters the network code (the check and the running process), before the level
  prefix is removed and secrets are masked. Reading the log cuts them from lines written by an earlier version too.

## Risks / Trade-offs
A transport error no longer shows sing-box's words. They stay in the Log section of the same page.
