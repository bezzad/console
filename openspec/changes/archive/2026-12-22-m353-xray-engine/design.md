# Design

## Context
sing-box runs as a local proxy only: a `mixed` listener on 127.0.0.1 with a free random port, its config on stdin, no TUN
and no OS route. Claude and Codex talk to the console's own `LoopbackProxy`, whose address stays the same while the engine
behind it changes. One worker starts and stops the engine (CON-370).

Checked in Xray-core v26.11.9 (latest stable on 2026-12-22), from its source and official docs:

| Need | Xray |
|---|---|
| Config without a file or argument | `run -c stdin:` |
| Check without starting | `run -test -c stdin:`, exit 0 or 23 |
| Loopback HTTP and SOCKS listener | `mixed` inbound |
| Hosts that go direct | routing rule `domain:<host>` to a `freedom` outbound |
| XHTTP | `network: xhttp`, `xhttpSettings` with `host`, `path`, `mode`, `extra` |
| Empty host | allowed; the client uses `serverName`, then the address |
| VLESS without encryption | `encryption: "none"` must be written |
| Its messages | on stdout, not stderr |
| Version | first line `Xray 26.11.9 (...)` |
| Release file | `Xray-linux-64.zip` and others, a zip on every OS, with a SHA-256 `digest` in the release API |

## Decisions
- **Xray alone, not behind sing-box.** Xray offers the same loopback listener, so it takes sing-box's place behind
  `LoopbackProxy`. One process per route, one worker, the same check, retry, stop and log. Chaining the two would add a
  second process and port and would need sing-box installed for nothing.
- **No traffic loop.** Neither engine changes OS routes, and its child gets no proxy variables, so its own connection to the
  server leaves directly. `network_direct` hosts go direct in both engines and stay in `NO_PROXY`.
- **One engine description, two values** (`NetworkEngine`). Name, repository, file name, asset name, arguments, version line
  and config writer differ; both output streams are read for both, as Xray writes to stdout and sing-box to stderr; download, digest, staging, version run, replace, start and stop are shared.
- **The saved form does not change.** An outbound stays in sing-box's shape, with the XHTTP extras added. The engine follows
  from `transport.type`, and Xray's config is written from it at start. It is never stored as a choice.
- **`extra` is untrusted.** It is decoded at most `network_extra_decodes` more times, only while it does not yet read as a
  JSON object, and is at most `network_extra_kb`. Only XHTTP's own client keys pass. In `downloadSettings` only address,
  port, TLS or Reality client keys and XHTTP keys pass. Keys that name files, sockets, dialers or certificates never pass
  (`masterKeyLog` writes a file, `sockopt` can choose an interface). Unknown keys are left out and only counted in the log.
- **Environment.** `XRAY_*` and `xray.*` variables are removed from the child: `xray.location.confdir` would merge other
  config files into ours.
- **Remove is refused in use.** The dialog names the connection and asks the owner to stop or switch first. Turning the
  route off inside Remove would send Claude and Codex direct without a clear decision. The server checks again under its
  lock, so a stale page cannot break a running tunnel. Only the console's own copy is removed, never one on PATH.
- **Editing the connection in use** to an XHTTP link without Xray is refused with the same sentence and button, because
  saving it would stop the running tunnel.

## Risks / Trade-offs
- Xray's release archive has no signature we check. The digest comes from the same GitHub API, as for sing-box.
- The engine's own port has no password, as today: random, loopback only, closed on Stop.
- The latest release may refuse an option of an old link. Its own cleaned words are then shown (CON-365).
