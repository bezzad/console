# m227: Console v2: the Chat tab holds general chats only

## Why
The owner installed console 2.94.0 and found it still far from the approved design (audit 2026-12-12,
`console-v2/m227/`). The first difference is a business one: in the design the Chat tab holds general conversations,
tied to no project; a project's parent (main) session and its threads live only in the Projects tab, and only the
parent session works with threads. The console listed every project session in the Chat tab and asked for a project
before a new chat.

## What changes
- CON-181 (added): the Chat tab lists no project main session and no thread; New chat sits under the list and starts a
  general chat in the console's own chats folder (`~/.local/share/dalan/console-chats`, 0700, outside the console
  folder with its keys); the header says "General chat" and has no project gear; the box says "Ask Dalan anything…"
  (a main session: "Message the parent session…", a thread: "Message this thread…"); the tab is «گفت‌وگو» in Persian.
- CON-17 (modified): the general chats' folder is allowed besides project folders; a general chat gets no project folder.
- CON-122 (modified): only a project's session may be the orchestrator; a general chat never hands tasks to threads.

## Not changed
Older sessions of a project that are not its main session stay in the Chat tab (nothing is hidden that has no other
place). The terminal and every other flow are unchanged.

## New settings
None. `DALAN_CONSOLE_CHATS` moves the chats folder (like `DALAN_CONSOLE_HOME`).
