## Why
The owner tried every saved connection. The page said "Connected · 286 ms", and neither Claude Code nor Codex worked.
`NetworkCheck.One` counts any HTTP status of an AI address as passed, so a 403 that refuses the server's country or
address is green too. Three more defects were found on the way: a ping that a system VPN answers by itself (14 ms for
an address that does not exist), a dead local port for running programs after Stop, and a SOCKS system proxy handed to
Claude Code, which has no SOCKS support.

## What Changes
- Connected is green only when Claude's and Codex's own API addresses answer through the tunnel and do not refuse it.
- When only one works, the page says which one, and why the other does not, in one short sentence. The log has the hosts, codes and times.
- A tunnel that carries traffic but no AI stays up: it is not restarted or stopped as a dead one.
- A ping that a system VPN answered says so and shows no ms. With a problem and a system VPN on, the page says that too.
- The console's local address stays for as long as the console runs. After Stop it leads straight out, so a Claude or Codex in
  the middle of its work goes on. It is always an HTTP proxy, also in front of a SOCKS system proxy.
- The log says "stop" when Stop was pressed, not "use".

## Capabilities
### Modified Capabilities
- `console` the network check, its states, the ping and the local address

## Impact
`agent/Dalan.Agent/Console` (check, route, ping, page texts), docs and tests. `network_probe_ai` keeps its old form and also
takes a name before an address (`claude=`, `codex=`); its start value changes. No new setting, no change in the store.
