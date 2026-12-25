# m178: the console saves tokens (compact, carry as text, plugins)

## Why
Owner (2026-12-07, 2026-12-08): after idle time, an account switch or a full account, Claude reads the whole chat again
at full price. Compacting while the prompt cache is warm is cheap: measured on Claude Code 2.1.337, the cache of a
subscription lives 1 hour and `/compact` reads from it. Many users also do not know the plugins that cut tokens.
The owner asked for all five parts in one release.

## What changes
- CON-99: `/compact` shows in the chat: "Compacting the chat…", then "Chat compacted: 49k → 5k tokens (manual|auto)";
  the context meter takes the new size; a reopened chat shows the same line from its transcript.
- CON-100: the console compacts an idle Claude chat bigger than `compact_min_tokens` by itself: when its account
  gets its first limit warning, after `compact_idle` seconds without use, and before a manual account switch. One
  chat at a time, only while the cache is warm. New settings: `compact_auto`, `compact_min_tokens` (40000),
  `compact_idle` (1500 s), `compact_cache` (3600 s), `compact_before_switch` (on).
- CON-101: a switch can carry the chat to the new account as plain text (user messages, Claude's replies, one line per
  tool call, no tool output) in a new session, shown as one thread with the old one. New settings: `switch_carry`
  (auto|resume|text, default auto: text only when the old account is full) and `carry_max_chars` (120000).
- CON-102: Settings get a Plugins page: codebase-memory, RTK and caveman, each installed or not, with an Install button
  that runs the plugin's own installer from its GitHub. A missing one is suggested by a count on the row. The index of
  codebase-memory stays fresh by its own `auto_index` (on by default); the console does not index. New settings:
  `plugins` (the list with its commands) and `install_timeout` (600 s).
- CON-103: each project in Settings → Projects gets two buttons: OpenSpec (`openspec init --tools claude` in its first
  folder) and RTK (`rtk init` there), each showing when it is already on.
