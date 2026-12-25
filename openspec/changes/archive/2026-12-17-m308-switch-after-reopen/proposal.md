# m308: a limited chat opened again still goes on after an account switch

## Why
The owner's report (2026-12-17): before, when a chat hit its usage limit and the owner picked another account, the
console told the session to go on (CON-95, CON-101). Now nothing happens.

The audit log shows the cause. The main session `0f2517af` hit its limit at 16:36:48 (`main_paused`, CON-227). Nobody
watched it for 30 minutes, so it was closed as idle at 17:07:34 (`IdleClose`, CON-133). The owner opened it again at
17:08:24 and switched at 17:08:36: `account_switch ... resumed: false`. A chat that opens again is a new `Chat` object
with `limited = false` (`Console/Chat.cs`, constructor), so `SwitchAccountNow` neither carried nor resumed; and its
`Resume.Clear(Sid)` then removed the kept pause too (CON-228). So both ways to go on were lost.

## What changes
- CON-314 (new): a chat that opens again on a main session whose pause is still kept (CON-227) opens as limited, with
  its reset time: the red state (CON-98) shows, and an account switch goes on as for a chat that stayed open (carry or
  resume, CON-101). A thread is not changed: the scheduler already moves a paused thread to the new account (CON-224).

No new setting.
