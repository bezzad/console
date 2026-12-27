In the order of risk. Each rule gets its failing test first (CON-ID), then the code.

## 1. Never more rights than the user (CON-20)
- [x] 1.1 Refuse an elevated Windows process before the port opens (`Main.cs`). A process never gets more rights while it runs,
      so this holds for every shell too. The console has no way round: CI runs Windows elevated, so `tests/contract` and the
      update check (CI-08) start it with a token without these rights (`tests/contract/normal_user.py`)
- [x] 1.2 Test: root and Administrator are refused by `serve`, `run` and `start`, with and without `--tunnel`; no port opens, so
      no shell. The older check in `Term.Open` stays, and no test can reach it

## 2. Security review (CON-24)
- [ ] 2.1 Review every auth provider (`auth dalan`, `proxy`, `local`) and the AI Gateway: path traversal, XSS in the chat
      output, auth bypass, CSP, cookie flags, replay of a code or token, secrets outside the sealed store
- [ ] 2.2 Check what an open event stream or terminal does when the login ends or the passkey is turned off
- [ ] 2.3 For each item a test that fails without its protection; each finding is fixed or written down for the owner

## 3. The data folder (CON-05)
- [x] 3.1 Remove `*.tmp` files of a stopped write at start, only after the port is ours (CON-469), so a live writer keeps its file
- [x] 3.2 Test: a store of a newer version stops the console and is not changed. The store's version stays 1

## 4. Uninstall (CON-06)
- [x] 4.1 `console uninstall`: show what goes, ask, then remove; refused while a console runs
- [x] 4.2 `docs/CONSOLE.md`: the command
