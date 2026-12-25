# m338 · Network: never locked, a log, clear reasons, a stop after crashes, a visible SSH setup

## Why
On an iPhone with agent 2.190.0 the owner added a V2Ray connection while another one ran. From then on Settings ›
Network showed "Offline", New and Stop did nothing, a QR add hung for 5 minutes and ended with "check the sing-box
installation" (sing-box was installed), and the page's Restart did not help; only a restart of dalan did.

The cause was one lock. The console stopped the old sing-box while holding the network lock; .NET raises the
process's Exited event from that wait too, and its handler took the same lock on another thread: a deadlock. Every
network request then waited forever (the page read that as Offline), the page's busy flag stayed on (New, Stop), the
gateway's timeout became the general "sing-box installation" text, and the console's own exit waited on the same
process, so Restart hung. Long installs also held that lock for minutes. There was no log to see any of it.

## What Changes
- CON-363: a network log file (`network.log`, turned over by size and count) with each step and its time; no link,
  UUID, key, password or full host. The page's **Log** section shows the last lines with Reload and Copy.
- CON-364: nothing waits on another network action. The Exited event never takes the lock on its own thread, the
  console's exit never waits for sing-box, installs and SSH setups hold no lock, a status read takes none, and the page
  gives up on an answer after 20 seconds instead of hanging. Stop, Use and New work during an install or a retry.
- CON-365: errors say their cause: sing-box's own words for a refused config (cleaned), the step and error of a
  failed server install, and TCP with a fake HTTP header named as a transport sing-box cannot run.
- CON-366: when sing-box ends `network_crashes` times in a row with no passed check, the route stops (closed) with
  the reason, until Reset or Use.
- CON-367: the SSH setup says what is installed, where and how long before approval, and shows its live output lines.

## Capabilities
### New Capabilities
None.
### Modified Capabilities
- `console` adds CON-363 to CON-367. CON-366 bounds CON-359's retries when sing-box itself keeps ending.

## New settings
- `network_crashes` (5), `network_log_kb` (512), `network_log_files` (3), `network_log_lines` (200).

## Impact
The agent's console network (`ConsoleNetwork.cs`, `NetworkLog.cs`, `NetworkProfiles.cs`, `NetworkSsh.cs`,
`SingBox.cs`, `TunnelProfile.cs`, `Config.cs`), its page (`network.js`, `net.js`, `i18n.js`, `app.css`), their tests,
`docs/CONSOLE.md` and `docs/CONSOLE-UI.md`.
