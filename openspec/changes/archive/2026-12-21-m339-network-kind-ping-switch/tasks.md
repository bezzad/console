## 1. Tests first
- [x] 1.1 CON-368: the status gives each connection's kind (vless, vmess, trojan, shadowsocks, json, ssh, system) and no server.
- [x] 1.2 CON-369: ping of all and of one answers at once, then gives ms or "timeout"/"refused"; nothing private in the answer or the log; the settings are checked.
- [x] 1.3 CON-370: Use on another connection logs the stop before the start, and two sing-box never run at once (a fake sing-box records overlaps).
- [x] 1.4 Browser: kind icon and label, the ping button and the ms with its word, at 320 px in both languages and themes.

## 2. Implementation
- [x] 2.1 `kind` in the public list; `source: json` kept on a JSON import.
- [x] 2.2 `NetworkPing`: background TCP connect with a limit and a timeout; results in the status.
- [x] 2.3 The route worker: stop, wait for the end, then start, no lock held around either.
- [x] 2.4 The page: icons, labels, Ping buttons, results.

## 3. Guide
- [x] 3.1 CONSOLE.md and CONSOLE-UI.md.
