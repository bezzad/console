# m180: the memory page in folders, and its export

## Why
Owner (2026-12-08, console 2.45.0): ⚙︎ Settings → Memory shows the full text of every rule in one long list, so the
page needs much scrolling. The owner also wants to take the memory out, per project and for all projects.

## What changes
- CON-105: the Memory page shows a folder for all projects, then one folder per project that has rules. Folders start
  closed; a rule shows only its title (its first line) and opens to its full text, edit and remove.
- CON-106: **Export all** downloads every rule as one Markdown file; a folder's download button downloads only it.

## Not changing
- No new setting, no server change: the page builds the file from the memory it already has.
