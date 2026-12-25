# m271: A thread takes its main chat's account only when it starts or goes on

## Why
The owner (2026-12-14): a switch of a main chat's account moved every thread of it, one by one, even finished, stopped and
cancelled ones, with one toast each (20 to 30 toasts). A thread whose chat was still open was restarted on the new account, and
could be sent a `/compact` (CON-100) or a carried chat (CON-101) first, so finished threads spent tokens.

## What changes
- CON-224 (changed): no thread moves when the main chat's account changes. Just before a thread starts or goes on, it takes the
  main chat's current account; nothing when they already match. A running thread is not cut. A finished, stopped, cancelled or
  closed thread is never woken. No toast for a thread's account. A thread picked by hand keeps its account.
- A thread a usage limit paused (CON-226) is looked at again on the main chat's new account at once, and goes on there when it
  has room.
- The setting `thread_follow_gap` and the `thread_account` event and toast are removed.
