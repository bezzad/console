# m288: Emoji reactions on chat messages

## Why
The owner: like Claude Desktop, a quick emoji on an answer says "good" or "seen" without a new message; and Claude can
answer the same way on the owner's message.

## What changes
- CON-285: on an answer, the message toolbar (CON-276) starts with a smiley. It opens one row of quick picks (👍 ❤️ 🎉 👀
  🚀 🙏). A pick shows as a small chip under the answer; a click on the chip (or the same pick again) takes it back. The
  reactions are kept with the session on the PC (page message `react` on the chat's stream; `/api/history` gives them
  back as `reactions`), so they survive a reload and show on every device.
- CON-286: Claude may react to the owner's last message by putting `[[console:react 👍]]` (a quick pick only) in its
  answer; the console's added system prompt says so in two lines. The console strips the marker (live and in the history)
  and shows a chip under the owner's message. It never costs an extra turn and never waits for anything.

New: page message `react` {key, emoji, on}; `assistant` events may carry `react`; the store keeps `session_reactions`.
No new setting.
