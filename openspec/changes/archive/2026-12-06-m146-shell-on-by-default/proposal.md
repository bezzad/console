# m146: the shell is on by default, with an on/off switch in Settings

## Why
Owner (2026-12-06): on a friend's phone the 🐚 Shell tab said "The shell is off: turn it on on the PC with dalan console
shell on." and the page had no way to turn it on.

## What changes
- CON-19: the shell is on after install (`shell_enabled` default true). ⚙︎ Settings › Console has a "Shell" switch that
  turns it off and on again; `dalan console shell on|off` still works. The page still cannot set the public address (403).
- An install that saved `shell off` keeps it off.
- Still: never as root, a fresh passkey login for a new shell, no Claude token in its environment, every change audited.

## Not changing
- No new setting key.
