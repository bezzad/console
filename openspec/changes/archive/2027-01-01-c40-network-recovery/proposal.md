# Proposal

## Why

On 2026-12-31 the connection of the owner was lost twice. Both times the console gave up after 5 tries (CON-373), closed the
route for good and nothing worked until the owner pressed play, the second time after 12 hours. Each thread and main session whose
turn was cut by it failed, and nothing of it went on.

## What Changes

- A lost connection is started again until a check passes. Nothing but the owner stops it. The waits stay those of `network_retry`.
- A turn of a thread that the network cut is no failure: its task goes back to the queue and goes on in its own session.
- Online work starts only on a connection that passed a check since it was last lost. Local models go on as before.
- The main session of a project goes on by itself too, and hears once that the connection is back.

## Capabilities

### Modified Capabilities

- `console` changes CON-359, CON-366, CON-370 and CON-373 and gets CON-620 to CON-623.

## Impact

`ConsoleNetwork.cs`, the thread queue, the resume loop and the chat's end of a turn. The settings `network_dead` and
`network_crashes` are gone; a saved value is ignored. No new setting: `network_retry`, `resume_backoff`, `resume_tries` and
`resume_tick` are used. The page, the store's version and the contract with `dalan` do not change. The page no longer meets the
state "Stopped"; its words stay there until the page is changed for another reason.
