# m322: A thread cleans up after itself

## Why
The owner keeps one more general thread rule in the console memory (`[[console:remember]]`): worktrees and temporary
branches are removed after each task. A new user has no such memory, and a thread that leaves its worktree and branch
behind fills the disk and the branch list. The other memory rules (topic, ended threads, continue, cancel, close,
`[[console:remember]]`) are already built in (CON-305, CON-323, CON-324).

## What changes
- CON-328 (new): the first message of a new thread tells it to remove the git worktrees and temporary branches it made
  when its task is done (also when it fails or is dropped), and the main session's built-in rule says the same, so it
  asks for it in each task.

## Not changing
- No new setting, no page change. Project rules (release, language, link format) stay out of the console.
