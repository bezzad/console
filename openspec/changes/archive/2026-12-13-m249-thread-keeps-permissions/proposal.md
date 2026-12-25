# m249: a reopened thread keeps the thread permissions

## Why
Owner (2026-12-13): threads are set to Full access, yet a thread asked for every Bash command. A thread got the thread
permissions (Settings › Chat › Threads › Permissions) only when its session was made. When its session opened again (a
new task after its chat closed, a `continue`, a usage limit, a restart, or a tap on the page) it opened with the
permissions of the page or "default", so Claude asked for each tool.

## What changes
- CON-204 (new): a thread's session SHALL always open with the thread permissions, the first time and every time again.

## Not changing
- No new setting. The main session and general chats keep their own permissions.
