# Proposal

## Why

While the main chat on Codex answers, a message was refused with "still answering: wait, or stop it first". The owner had to
wait and send it again. On Claude it was already taken.

## What Changes

- In a main chat on Codex a message sent during an answer is taken at once, waits at the end of the chat and goes after the
  answer, one at a time and in order.
- The label of a waiting message says what it waits for: this answer, or room on the account.
- The queue of a Codex chat is kept over a restart, with its photos and files.
- Found on the way: a thread whose task was tied to an account went on there after the owner had picked another one in its
  own chat. The owner's pick now wins, also when automatic resume had already queued the task.

## Capabilities

### Modified Capabilities

- `console` changes CON-277 and CON-360 and gets CON-615 to CON-617.

## Impact

`Chat.cs`, `Threads.cs`, and the chat of the page. The store gets one new key, `held`; an older version ignores it. The chat
stream gets two optional fields: `why` on a waiting message and `at` on `unqueued`. No new setting, endpoint or contract change.
A thread's own chat and the AI Gateway still take one message per answer.
