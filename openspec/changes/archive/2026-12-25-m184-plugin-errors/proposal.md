# m184: a failed plugin says why in one line, and OpenSpec installs without root

## Why
Owner (2026-12-09): turning OpenSpec on in a project failed, and the card showed npm's raw error lines
(`npm ERR! ... EACCES`). npm's global folder was `/usr/local` (root's), so `npm install -g` could not write, even
though `openspec` was already in `~/.local/bin`. The page should show a short reason (like "no permission to write in
this folder"); every other detail and every command belong in the agent's log only.

## What changes
- CON-118 (new): a failed job gives the page only why (denied, network, timeout, missing, failed) and the folder or
  program it is about; the page shows one short sentence under the chips and in the toast. Every line a job prints
  goes to the agent's log (`journalctl --user -u dalan`), never to the page.
- CON-118: getting the latest version of a tool already on the PC may fail; the one on the PC is used then.
- CON-118: on Linux and macOS, `npm install -g` goes to `~/.local` when npm's global folder is not the user's.
- CON-102, CON-103, CON-117 (changed): "the failure's last output lines" becomes the short reason of CON-118.
