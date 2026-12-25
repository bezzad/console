## 1. Rules first
- [x] 1.1 Failing tests: links (extra encoded once and twice, bad JSON, too large, empty host), engine choice, Xray config
- [x] 1.2 Failing tests: asset names, digest mismatch, archive safety, install, update, remove, remove in use
- [x] 1.3 Failing tests: switch between engines, restore after restart, no secret in log, status or arguments

## 2. Console
- [x] 2.1 Shared engine code with sing-box and Xray; Remove
- [x] 2.2 Link reader and Xray config
- [x] 2.3 Route worker, status and actions by engine
- [x] 2.4 Page: two program rows, Install Xray in the connection's row, texts in both languages, gallery

## 3. Proof
- [x] 3.1 CI: the real Xray accepts the config, and a local XHTTP round trip passes
- [x] 3.2 docs/CONSOLE.md, docs/CONSOLE-UI.md, docs/UI.md
- [x] 3.3 Review the diff, CI and the screenshots
