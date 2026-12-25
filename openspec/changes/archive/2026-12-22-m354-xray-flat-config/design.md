# Design

## Context
Read in the Xray-core source at each tag, not only in the release notes (v26.12.22 has none about this):

| Our field | v26.12.22 | Since |
|---|---|---|
| VLESS, VMess `settings.vnext` | removed, an error | flat VLESS v25.9.10, flat VMess v25.10.15 |
| Trojan `settings.servers` | removed, an error | flat v25.10.15 |
| flat VLESS | `address`, `port`, `id`, `encryption`, `flow` | `encryption: "none"` must still be written |
| flat VMess | `address`, `port`, `id`, `security` | |
| flat Trojan | `address`, `port`, `password` | |
| routing rule `type: "field"` | not read any more | v26.10.21 does not read it either; no longer written |
| `streamSettings.network` | read, `method` is the newer name | both read, no warning |
| Reality `publicKey` | read, `password` is the newer name | both read, no warning |
| `xhttpSettings` and `extra` | all our keys are read | `sessionID*` names since v26.6.22 or v26.6.27 |
| `mixed` inbound, `freedom` outbound, `log` | no change | we write no DNS |

## Decisions
- **One form, no switch by version.** The flat form works on both sides of the removal, so the config never depends on the
  installed version.
- **Oldest supported: v26.10.21.** It is the oldest stable release that reads every field we write. The stable release
  before it, v26.3.27, accepts the flat form but silently ignores the `sessionID*` options of a link.
- **Too old is checked by version, before the config check**, because an old Xray's own words would not say what to do.
  A connection that already runs is not stopped for it; its row shows the note and Update Xray.
- **CI follows the latest release** through GitHub's `releases/latest` redirect (no API limit) and checks the file against
  the release's own digest file. A new release that breaks us turns the next agent PR red. The oldest is pinned.

## Risks / Trade-offs
- A breaking Xray release can turn an unrelated agent PR red. That is wanted: owners press Update and get that release.
