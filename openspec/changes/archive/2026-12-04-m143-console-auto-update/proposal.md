## Why
Owner (2026-12-05): the console can update Dalan with a button, but it never does it by itself. The server offers an update (AGT-26) only when the agent connects, and its only guard is "no visitor request for `idle_seconds`": a console left closed while Claude works would be restarted, and every session stops.

## What changes
- CON-67 (new): ⚙︎ Settings → Console has an **Automatic update** switch (on by default). When on, the console checks for an update every `auto_update_check` seconds and installs it (the CON-53 run) only when the console is idle: no chat working or waiting for an answer, no Claude session busy on the PC (`claude agents`), and no use of the page, a terminal or a Claude/Codex terminal for `auto_update_quiet` seconds. A downloaded update waits on the button ("installs when idle"); pressing it installs at once.
- AGT-26's switch on the server's `update` waits for the same idle console, and does not happen while the switch is off.

## Impact
`agent/Dalan.Agent/Console` (Config, Update, Api, Term, web/settings.js, i18n.js, app.css), `agent/Dalan.Agent` (Program, Updater), tests (AutoUpdateTests, test_dalan_console.py), docs/CONSOLE.md.

New settings (console's own store, `dalan console` folder): `auto_update` (true), `auto_update_check` (3600 s), `auto_update_quiet` (600 s).
