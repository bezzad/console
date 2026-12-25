## Why
A connection in Settings › Network had up to three text buttons: Use, Stop and Reset. The owner asked for one icon button:
play, then connecting, then a red stop when it is connected.

## What Changes
- Each connection has one icon button in place of Use, Stop and Reset. Off: play. Connecting or retrying: a turning ring,
  a press cancels. The tunnel runs: a red stop.
- A stopped route (CON-366, CON-373) shows play; a press starts it again from zero, as Reset did.
- Stop and then play does what Reset did for a running connection. A lost route still reconnects by itself (CON-359).
- The reason of a problem stays under the connection, and the badge beside the title still says the state.
- The texts and styles of Use and Reset are gone.

## Capabilities
### Modified Capabilities
- `console` the buttons of a network connection

## Impact
`agent/Dalan.Agent/Console/web`, docs and tests. The console's network actions stay as they are: play sends `use`, or `reset`
for a stopped route. No new setting, no change in the store.
