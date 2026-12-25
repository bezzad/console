# m171: the console watches a session's pull requests

## Why
Owner (2026-12-07): a session that waits for the CI of a pull request gives no sign. The owner cannot tell if it
works, waits for CI or is done. Claude Desktop shows each pull request of a thread as a small coloured badge, drops
it when merged and tells the thread. The console should do the same, and tell the session itself, even when the
owner is in another session or the page is closed.

## What changes
- CON-92 (new): a GitHub pull request link the AI prints (or a tool result shows) in a session is watched by the
  agent on the PC with `gh pr view`, every `pr_watch_interval` seconds, with no page open.
- CON-93 (new): a badge per watched pull request (`PR336` and a coloured dot) in the chat bar and on the session's
  card: amber while CI runs, green when it passed, red when it failed, violet when merged. It opens the pull request.
  A merged or closed one goes away after `pr_watch_keep` seconds. A session with one is in "Active".
- CON-94 (new): when its CI passes or fails, or it is merged or closed, the console sends the session a short
  message, once. A busy session gets it after its turn; a closed one is opened again for it. The AI's system prompt
  says it need not wait for CI.

## New settings
| Setting | Default | Meaning |
|---|---|---|
| `pr_watch` | true | Watch pull requests at all (`dalan console prs on\|off`) |
| `pr_watch_interval` | 60 s | Time between two checks (`dalan console prs interval N`) |
| `pr_watch_hours` | 24 | A pull request is watched this long at most |
| `pr_watch_keep` | 600 s | A merged or closed badge stays this long |
| `pr_watch_max` | 5 | Pull requests watched per session (the oldest goes) |
| `gh` | gh | GitHub's CLI; not on PATH: the usual install folders |

## Not changing
- Only GitHub, with the PC's own `gh` login. No GitLab.
