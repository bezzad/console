# m339 · Network: each connection's kind, a ping, and a clean switch

## Why
The owner names connections freely (on an iPhone, agent 2.192.0) and then cannot tell a VLESS from an SSH or a JSON
import. There is no way to see which server answers fastest. And pressing Use on another connection while one runs
must never leave two sing-box processes or let the old route's retry start again over the new one.

## What Changes
- CON-368: each connection in the list shows its kind as an icon and a small label (VLESS, VMess, Trojan, Shadowsocks,
  JSON, SSH, System proxy). The browser gets only the kind, never the server or the link.
- CON-369: **Ping** tests every connection (a button on top) or one (a button on its row). The console opens a TCP
  connection straight to the server's host and port (the system proxy's for System), in the background, at most
  `network_ping_parallel` at a time, each within `network_ping_timeout`. The row shows "120 ms" with a good, fair or
  slow colour and its word (`network_ping_good`, `network_ping_slow`), or a short reason ("No answer"). It holds no
  network lock and never goes through the route; Dalan's own hosts are not touched. Each result goes to
  `network.log` with the masked host only.
- CON-370: one worker starts and stops sing-box. Use on another connection first stops the running sing-box and waits
  until it has ended, then starts the new one; a retry of the old route is dropped. No network lock is held while
  sing-box stops or starts. A new start that fails leaves a clear state and reason (Retrying or Stopped), never two
  sing-box processes and never a locked page.

## Capabilities
### New Capabilities
None.
### Modified Capabilities
- `console` adds CON-368 to CON-370. CON-370 refines how CON-364's route changes run.

## New settings
- `network_ping_timeout` (3 s), `network_ping_parallel` (4), `network_ping_good` (300 ms), `network_ping_slow` (800 ms),
  `network_stop_timeout` (15 s).

## Impact
`ConsoleNetwork.cs`, `NetworkProfiles.cs`, `NetworkPing.cs` (new), `SingBox.cs`, `Config.cs`, the page (`network.js`,
`ui.js`, `i18n.js`, `app.css`), their tests, `docs/CONSOLE.md` and `docs/CONSOLE-UI.md`.
