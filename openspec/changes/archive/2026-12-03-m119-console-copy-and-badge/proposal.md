# m119: console chat: copy a code block, project badge on the title

## Why
The owner (2026-12-02) asked for two things in the console chat:
- a copy button on every code block (Claude's markdown, and the boxes of tool input and output, and permission boxes);
- the title of a new session must show its project (`New session` + `ArcaneBot`), so the owner sees at once that the right project is picked.

## What changes
- CON-30 (new): every code block of the chat has a copy button at its top right (left-to-right and right-to-left pages, phone, light and dark); it copies the block's text only.
- CON-31 (new): the chat bar shows the session's project name as a badge after the title, for a new session and for an open one.
- No server change, no new setting. The other asks of the owner (account per session, shared memory) are separate milestones.
