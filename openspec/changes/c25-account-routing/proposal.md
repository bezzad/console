# One list of accounts decides who gets work

## Why

Threads went on being started on the computer's own sign-in (`pc`) after its login had ended. The page never shows that sign-in
(CON-302), so the owner could not see it or stop it. The scheduler always had it in its list, a failed sign-in only made its usage
"unknown", and nothing took it out: every task on it failed at once. By reading the code we also found that a deleted account that was
the default, or that a chat or a pin still named, was silently replaced by `pc`.

## What Changes

- One place says whether an account may get work, and why not: deleted, suspended or signed out. The scheduler, the main session's
  move, the AI Gateway, the usage report, new chats and the last check before a start all ask it.
- The computer's own sign-in is picked by the console itself only where the page shows it: as the default, or with no other account.
- A refused sign-in takes the account out of the automatic choice until its sign-in changes or works again. A usage limit, a busy
  server and a network failure do not.
- A task whose sign-in was refused goes on, in its own session, on another account that fits. One with a pinned account waits and
  says what to do. The main session is told once.
- A deleted account leaves the default, the caches and the waiting work at once.

## Capabilities

### New Capabilities

### Modified Capabilities

- `console`: CON-557 to CON-562 are new.

## Impact

`AccountGate.cs` is new; `Accounts.cs`, `CodexAccounts.cs`, `Capacity.cs`, `Usage.cs`, the threads, the chat, the gateway and the page's
usage line change. The store gets one new part, `account_out` (a short hash and a time, never a token); its version stays. No new
setting and no new route. `GET /api/state` has a new optional field `signed_out` on an account. The contract with `dalan` does not change.
