# m116: `dalan console` from the tested C# console (console stage 3)

## Why
The owner built and tested a C# web console on their PC (ArcaneBot, `dalan-console/`: one Native AOT file, no
package, 22 black-box tests). It is brought into the agent as `dalan console`, so the console ships with the agent.
Owner (2026-12-02): keep its behaviour, routes and tests; nothing ArcaneBot-specific; same AOT file, minimal
dependencies; do not touch the console now on the PC (ports 8791 and 8790).

## What changes
- `agent/Dalan.Agent/Console/`: the console's code (namespace `Dalan.WebConsole`) and its page (`web/`, embedded).
  `dalan console <command>` runs it (the same commands: `serve`, `init`, `enable|disable`, `info`, `health`,
  `accounts`, `projects`, `shell`, `auth`, `url`, `name`, `port`, `audit`, `sessions`, `wipe`).
- Not brought over (ArcaneBot-specific): the move from the older folder, the import of the Python console's plain
  files, `forget-plain`, and their test.
- Its own folder `~/.config/dalan/console` and port 8792, so the console now on the PC (`~/.config/dalan-console`,
  8791) and the Python one (8790) are not touched.
- `tests/console/`: the tests, run by CI against the Native AOT linux-x64 agent.
- Rules: CON-01, CON-03, CON-04, CON-07, CON-17 and CON-19 move here from m100, as the tested console does them; new
  CON-25 (gateway gate), CON-26 (`auth dalan`), CON-27 (one token per Claude).
- Owner (2026-12-02): the tested console wins for the console itself. m100 drops CON-08 to CON-12, CON-15 and CON-18
  (design section 0); its other console rules (Windows ConPTY and DPAPI, `console_off`, alerts, notices) are later
  steps on top of this console.
