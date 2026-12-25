## Why
Xray v26.12.22 removed the nested outbound form (`settings.vnext`, `settings.servers`) that m353 writes, so every XHTTP
connection is refused after Update Xray. m353 was tested only with v26.11.9, and the raw Go error filled the toast.

## What Changes
- Xray's config uses the flat outbound form for VLESS, VMess and Trojan. Saved connections work as they are.
- An imported Xray JSON may use the flat form and its newer names (`method`, Reality `password`).
- An installed Xray that is too old says so, with Update Xray beside it.
- A refused config is one short sentence in the toast. The program's own words are only in the network log.
- CI runs the real program at the latest stable release and at the oldest version we support, over VLESS, Reality and XHTTP.

## Capabilities
### Modified Capabilities
- `console` Xray's config, its supported versions and the refusal's words

## Impact
`agent/Dalan.Agent/Console` (Xray config, JSON import, version check, page texts), docs and tests. No new setting, no
change in the store.
