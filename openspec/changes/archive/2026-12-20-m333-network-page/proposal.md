# Proposal

## Why
The owner sent a phone screenshot of Settings › Network (2.185.0): spacing is wrong (a card with too much space, a note touching the card edges, a divider with no padding), New connection opens a box over the page, and an SSH install gives no sign of what it is doing or where it failed.

## What Changes
- Network uses the same rows and boxes as Devices: one `.set-box` per topic, rows on the box's edges, one padding, no loose text.
- New and Edit open as a form inside the page. The SSH questions (server key, password, plan) also stand inside the page.
- An SSH setup (and the sing-box install) shows its steps live: connect, sign in, download, install, start the service, test the connection. Each has a state (waiting, running, done, failed) and a reason in words.

## Capabilities

### New Capabilities

### Modified Capabilities
- `console` adds the network page layout, the inline form and the live install steps.

## Impact
The embedded agent (ConsoleNetwork, NetworkSsh, NetworkProfiles), Settings › Network, the console gallery, `docs/CONSOLE-UI.md` and tests change. No new setting.
