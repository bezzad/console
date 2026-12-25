# m340 · Network: "Connected" only when traffic really passes

## Why
On agent 2.192.0 the owner saw "Connected" on the network page while Claude and Codex could not reach their services,
and had to run their own sing-box by hand. The console's sing-box is only a local proxy (a `mixed` inbound on
127.0.0.1, no TUN); Claude Code and Codex reach it through `HTTPS_PROXY`/`ALL_PROXY` set on their processes, via one
loopback relay of the console. The check only asked one light address (`network_probe`, www.gstatic.com), so a route
that reaches it but not the AI services was green. And each Use or New moved the relay to a new port: a Claude or
Codex terminal (and a Claude turn) still running kept the old, closed port and had no traffic at all.

## What Changes
- CON-371: a check passes only when, through the route, `network_probe` answers 2xx **and** each address of
  `network_probe_ai` (api.anthropic.com, chatgpt.com) answers with any HTTP status, all in the background within
  `network_timeout`. The page says Connecting (no result yet), "sing-box is up but no traffic passes" with the reason
  (a failed check while it runs), Connected with the probe's ms, or Retrying (N) with the reason.
- CON-372: the loopback address keeps its port while the network is on (Use, New, Reset and retries change only its
  target), so running Claude and Codex processes follow the new route. Dalan's own hosts (`network_direct`) are in
  `NO_PROXY` and also go direct inside sing-box (a route rule). After Stop new processes get no proxy variables and a
  running Claude chat starts again without them.
- CON-373: after `network_dead` failed retries with no passed check, the route stops, closed, red "Stopped" with
  "no traffic passed after N tries" and the last reason, also in `network.log` (hosts of the probes only, never a
  link, UUID, key or password). Reset or Use starts it again. No network lock is held while it stops.

## Capabilities
### Modified Capabilities
- `console` adds CON-371 to CON-373. CON-371 refines CON-341; CON-373 bounds CON-359's retries.

## New settings
- `network_probe_ai` ("https://api.anthropic.com/,https://chatgpt.com/"; empty turns the AI check off),
  `network_dead` (5 retries).

## Impact
`ConsoleNetwork.cs`, `NetworkCheck.cs` (new), `TunnelProfile.cs`, `Config.cs`, `CommandLine.cs` if it lists options,
the page (`network.js`, `i18n.js`, `gallery.js`), tests, `docs/CONSOLE.md`, `docs/CONSOLE-UI.md`.
