## 1. Thread account on start (CON-224)
- [x] 1.1 Spec: CON-224 changed
- [x] 1.2 `Threads.SyncAccount` before each start or go-on; `Chat.SwitchAccount(…, "thread_start")` with no compact, carry or resume
- [x] 1.3 Remove `FollowAccount`, `Followed`, `thread_follow_gap`, the `thread_account` toast
- [x] 1.4 `Threads.ParentSwitched`: a paused thread is judged on the new account at once
- [x] 1.5 Tests: no toast, a finished thread is not woken, the next task takes the account; a paused thread goes on, on the new account
