# m244: A project's chat keeps its messages when the owner comes back from the project list

## Why
The owner (2026-12-12): in a project's main session, going to the Projects page and back froze the chat, erased its
messages, and asked again "Make it the main session?"; the typed text was touched too. Two causes in the console page:
a tap on the project's row opened the chat again from nothing (cleared messages, closed the live stream, read the history
again), and the page's list of main sessions was read only at start, so a project's new chat (or a chat carried to a new
id) was not known as its main session and the tap opened an empty new chat in its place.

## What changes
- CON-200: a tap on the project whose chat is open shows that chat again, as it is; it is never reloaded.
- When a project's chat gets its id, the page reads the main sessions from the PC again.
