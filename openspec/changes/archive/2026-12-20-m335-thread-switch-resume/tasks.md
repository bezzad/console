## 1. Tests first
- [x] 1.1 CON-360: a Claude thread limited on one account goes on once after its own chat switches it; no "account was switched" message.
- [x] 1.2 CON-360: a thread the owner stopped stays stopped after its own chat switches it.
- [x] 1.3 CON-360: a Codex thread limited on its quota goes on once after its own chat switches its Codex account.

## 2. Implementation
- [x] 2.1 `Chat.SwitchAccount` and `SwitchCodexAccount` hand a thread's switch to `Threads.OwnerSwitched`.

## 3. Guide
- [x] 3.1 CONSOLE.md.
