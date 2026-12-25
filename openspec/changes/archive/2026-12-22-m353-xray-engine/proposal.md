## Why
A VLESS link over XHTTP cannot run on sing-box: official releases answer "unknown transport type: xhttp". Xray-core, the
project that made XHTTP, runs it. The owner approved Xray beside sing-box, installed, updated and removed on the same page.

## What Changes
- Settings › Network gets a second program row, Xray, the same as sing-box's: version or "not installed", Install, Update.
- Both rows get Remove. It asks first, says which connections need the program and is refused while the route uses it.
- The console picks the engine from the link: XHTTP (also written splithttp) runs on Xray, everything else on sing-box as now.
- An XHTTP link without Xray is saved and its row offers Install Xray. It is not an error.
- The link reader keeps `extra` (URL-encoded once or twice), `spx`, `pqv` and `encryption` for XHTTP links.

## Capabilities
### Modified Capabilities
- `console` Settings network page, its link reader and the program that runs a connection

## Impact
`agent/Dalan.Agent/Console` (engine install and run, link reader, route worker, defaults), the embedded page, docs and
tests. No new package, no new listener kind, no change for existing connections. New settings: `network_extra_kb` (16),
`network_extra_decodes` (2).
