Archived 2026-12-27, without a spec sync: its rules that are still open are not built. An unticked task was not built here; the line under it says where it went.

Each stage is its own milestone and PR. A rule's ID moves to the front of its title in the PR that adds its test (proposal).

## 1. Prerequisites in the agent and the server
- [x] 1.1 Bot public or private (REL-64): milestone m101, PR #242 (`console_off` is in REL-66)
- [x] 1.2 Link a bot to a site of the same owner (REL-65): milestone m102, PR #244
- [x] 1.3 Owner-only console icon in the chat header of a linked bot (REL-67, CLI-153): milestone m103, PR #245
- [x] 1.4 The agent serves a site in-process, with no local port (AGT-24): milestone m104, PR #246
- [x] 1.5 Launcher and versions folder; restart after a crash on every system, Windows too (AGT-25): milestone m107, PR #249
- [x] 1.6 Build `dalan-windows-arm64.exe` in a release (DEL-12): milestone m106, PR #248
- [x] 1.7 Signed release manifest; the private key only in CI (DEL-11): milestone m108, PR #250
- [x] 1.8 `install.sh` / `install.ps1` on the sites domain root too, with no foreign host (AGT-29; `dalanet.ir` keeps it too): milestone m105, PR #247

## 2. Update and rollout
- [x] 2.1 `update` and `update_required` when a session opens; `Sites:AgentMinVersion`; the release's version in the agent (SITE-43, DEL-13): milestone m109, PR #251
- [x] 2.2 Background download, signature check, install when idle, rollback, `dalan update` (AGT-26, AGT-30): milestone m110, PR #253
- [x] 2.2b Blocked warning and update reports (AGT-27, AGT-28): milestone m113, PR #255
- [x] 2.3 Update reports, failure rate per version in the admin panel, automatic halt (ADM-30, ADM-31): milestone m113, PR #255
- [x] 2.4 Beta versions: the user turns them on; an admin makes a version public (ADM-32): milestone m114, PR #256
- [x] 2.5 Security alert door for the agent and Dalan's own alerts; revoke link (NTF-15 to NTF-18): milestone m115, PR #258

## 3. Console core (zero packages)
- [x] 3.0 The owner's tested C# console as `dalan console` (CON-01, CON-03, CON-04, CON-07, CON-17, CON-19, CON-25 to CON-27): milestone m116; it replaces CON-08 to CON-12, CON-15 and CON-18 (design section 0)
- [ ] 3.1 Console folder, owner-only modes, README, no leftover temporary file (CON-03, CON-06). Built in m116 (PR #260): folder, modes, no temporary file (CON-03). Missing: README in the folder, `uninstall` (CON-06)
      Closed: `uninstall` is c14 4 (CON-06). Folder and modes are built (CON-03). A README in the folder is dropped: the data is described in `docs/CONSOLE.md` and `src/Console/README.md`.
- [ ] 3.2 Sealed store: AES-GCM, key from DPAPI / Keychain / key file, atomic write, schema and migration (CON-04, CON-05). Built in m116 (PR #260): AES-GCM, DPAPI, key file, atomic write, a newer schema is refused. Missing: Keychain (macOS uses the key file, CON-04), a `*.tmp` of a power cut deleted at start, a test of CON-05
      Closed: the leftover `*.tmp` and the CON-05 test are c14 3. Keychain is an open question of c14; CON-04 holds as written.
- [x] 3.3 Audit log in the folder, sealed lines (CON-07): milestone m116, PR #260
- [ ] 3.4 `dalan console`: name the PC site once (done by `dalan console setup`, m117, CON-28), link the PC's bots, `uninstall` removes everything (CON-02, CON-06). Missing: linking the PC's bots, `uninstall`
      Closed: one site is built (`dalan console setup`). Linking bots is Dalan's (CON-02); `uninstall` is c14 4.
- [x] 3.5 Turn it on from Dalan: the Console guide and one command; the agent serves the console (CON-28, CON-29, CLI-162): milestone m117

## 4. Console access
- [x] 4.1 Outer gates: dropped, the tested console's `auth proxy|dalan` instead (CON-25, CON-26, m116)
- [x] 4.2 Console passkey: dropped (design section 0)
- [x] 4.3 Console session and recent logins: dropped, the tested console's cookie instead (CON-25)
- [ ] 4.4 Only a private bot with a passkey; the server sends `console_off`, the agent cuts at once (REL-66, CON-13). Missing: `console_off` is in no code
      Closed: Dalan's (bots, REL-64 to REL-66, CON-13). `console_off` is not in the console or its contract.
- [ ] 4.5 Alerts for passkey change and new PC, revoke link (CON-14). Built: the owner hears of a new passkey (SITE-40), the server's door (NTF-18). Missing: the agent never calls it, no `/.console/revoke`
      Closed: Dalan's (CON-14). The console has no revoke route and the contract has no message for it.

## 5. Console features
- [x] 5.1 SSE with replay of chat events; the page and its CSP are the tested console's (CON-25): m116 (PR #260) and m156 (PR #373, CON-77). The headers of CON-16 (`Last-Event-ID`, `X-Console`) are replaced by the event number and the CSRF token
- [x] 5.2 Claude Code chat per project, one token per Claude (CON-17, CON-27): m116
- [ ] 5.3 Shell: off by default, CLI only, never root, idle close; ConPTY and forkpty by P/Invoke (CON-19 to CON-22). Built: the shell is on by default since m146 (CON-19), idle close (CON-71), ConPTY and a pty (CON-84), no root on Linux and macOS. Missing: refuse an elevated Windows process, a test of "never root" (CON-20)
      Closed: c14 1 (CON-20).
- [ ] 5.4 Bot notices: done, waiting for a permission (CON-23). Missing: not built
      Closed: Dalan's (CON-23). The contract has no event for it.

## 6. Security review and release
- [ ] 6.1 Security review: path traversal, XSS in chat output, auth bypass, CSP, cookie flags, replay (CON-24)
      Closed: c14 2 (CON-24), not done yet.
- [x] 6.2 Package check: zero packages in the agent (ARC-06 test); AOT and trim with no warning on every system (CON-01; warnings are errors, `agent-release` builds all six systems): m116, PR #260
- [ ] 6.3 Beta to about 10 people; stable after zero failures; docs (DESIGN, ARCHITECTURE, PAGES, llms.txt); archive m100
      Closed: the beta is an open question of c14. Dalan's documents are Dalan's; the console has its own in `docs/`.

## 7. Clean up ArcaneBot
- [x] 7.1 Removed (2026-12-03, ArcaneBot 94d4d6e; its install.sh also stops the old units and deletes their folders): the Python console (`console/`) and `dalan-console/` from bezzad/ArcaneBot (owner, 2026-12-02)
