In the order of risk. Each rule gets its failing test first (CON-ID), then the code.

## 1. Never more rights than the user (CON-20)
- [ ] 1.1 Refuse an elevated Windows process, before the port opens and for every new shell. CI runs Windows elevated
      (`tests/contract`, CI-08), so the tests and the update check need a way to go on that no user setting can reach
- [ ] 1.2 Test: root is refused by `serve`, by `run --tunnel` and for a shell

## 2. Security review (CON-24)
- [ ] 2.1 Review every auth provider (`auth dalan`, `proxy`, `local`) and the AI Gateway: path traversal, XSS in the chat
      output, auth bypass, CSP, cookie flags, replay of a code or token, secrets outside the sealed store
- [ ] 2.2 Check what an open event stream or terminal does when the login ends or the passkey is turned off
- [ ] 2.3 For each item a test that fails without its protection; each finding is fixed or written down for the owner

## 3. The data folder (CON-05)
- [ ] 3.1 Remove `*.tmp` files of a stopped write at start, only after the port is ours (CON-469), so a live writer keeps its file
- [ ] 3.2 Test: a store of a newer version stops the console and is not changed. The store's version stays 1

## 4. Uninstall (CON-06)
- [ ] 4.1 `console uninstall`: show what goes, ask, then remove; refused while a console runs
- [ ] 4.2 `docs/CONSOLE.md`: the command
