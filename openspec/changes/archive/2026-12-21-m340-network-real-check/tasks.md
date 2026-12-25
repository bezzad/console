## 1. Tests first
- [x] 1.1 CON-371: a route whose proxy accepts and closes is never Connected; the check names the host and the reason.
- [x] 1.2 CON-372: Claude and Codex turns get the proxy variables while on (NO_PROXY with Dalan's hosts), none after Stop; the loopback port stays across Use; sing-box gets a direct rule for Dalan's hosts.
- [x] 1.3 CON-373: with `network_dead` 1 a dead tunnel stops with its reason.

## 2. Implementation
- [x] 2.1 `NetworkCheck`: the light probe and the AI addresses, in parallel, through the route.
- [x] 2.2 States blocked and Connected with ms; the reason in the status; the stop after `network_dead`.
- [x] 2.3 A stable loopback port; the direct rule in the sing-box config.
- [x] 2.4 The page: labels, the reason line, the gallery.

## 3. Guide
- [x] 3.1 CONSOLE.md and CONSOLE-UI.md.
