# The thread queue says how many places there are and why each thread waits

## Why

The setting `thread_max` sat in a closed part of Settings › Models › Task routing, and nothing on the page said how many threads may
work now. The accounts' room often allows fewer than the maximum, but the page never showed that number. A waiting thread said only
"Queued"; its reason was one word inside a closed line, without the thread that holds it back. By reading the code we also found:

- "No room" had one reason for two cases: no account for this task, and every place of all accounts taken.
- The reset time was the first one of any full account, also of an account that this task could never use.
- With all places taken a thread said "waiting for a slot" even when its real problem was a signed-out account.
- A thread that waits for another try, or for the owner's message in its own chat, had no reason or an old one.

## What Changes

- Settings › Models › Child threads has "Maximum parallel threads". The bounds come from the console, and the default stays 3.
- The threads list starts with the numbers of the scheduler: running, places now, maximum, and why there are fewer places.
- Every waiting thread says its reason on its card, with the threads that hold it back, the accounts and the next known reset.
- "Waiting for CI", queued, blocked, failed and running are different words and icons.
- The page and the reports to the main session read the same record, which the scheduler writes. The page computes nothing itself.

No rule of who starts when changes.

## Capabilities

### New Capabilities

### Modified Capabilities

- `console`: CON-563 to CON-569 are new.

## Impact

`Threads.Standing.cs` is new; `Capacity.cs`, `Routing.cs`, the threads, `Api.cs`, `Config.cs` and the page's threads list and Models
settings change. `GET /api/threads` gets `capacity`, and a thread's `route` gets `by`, `accounts`, `pinned`, `broken` and `refused`; the
chat's stream gets the event `capacity`. All are new optional fields. No new setting, no new route, no change of the store's version
or of the contract with `dalan`.
