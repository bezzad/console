## Why
Owner report (2026-12-04): a pasted or attached photo in a console chat goes to Claude only as a path ("Attached file: /home/…/console-uploads/….png"):
1. Every photo is a file on the PC, and the uploads folder grows.
2. A path to a private file is shown in the chat and in the transcript.
3. The owner cannot see which photo was sent: a paste that missed the clipboard sends the old photo, unseen.

## What changes
- CON-54 (new): a photo (PNG, JPEG, GIF, WebP, up to `image_mb`) is kept only in memory and goes to Claude inside the message, as Claude Code's own image block. The message box shows a thumbnail before sending; the chat shows the photo in the bubble, live and from the history, and a tap opens it large. Codex gets it as a temporary file for that one turn. Other files stay as before (a path).

## Impact
`agent/Dalan.Agent/Console` (Api.cs, Chat.cs, Sessions.cs, Config.cs, new Images.cs, web/chat.js, web/net.js, web/app.css, web/i18n.js), `docs/CONSOLE.md`, tests. New setting: `image_mb` (5).
