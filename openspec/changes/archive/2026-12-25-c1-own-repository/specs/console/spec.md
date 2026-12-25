## MODIFIED Requirements

### Requirement: CON-01 One file, zero packages
The console SHALL be the program `console` (CON-470): one native file per system and CPU. It SHALL use no package: only the .NET base library and P/Invoke to the system, with no Native AOT or trim warning. Its page SHALL be inside the file; nothing loads from another host.

#### Scenario: Built once
- **WHEN** the release builds the program
- **THEN** it is one file with no warning, and `console info` works from it

### Requirement: CON-35 Restart from the page
⚙︎ Settings SHALL show the console's version and data folder, and a Restart button. Restart SHALL read everything
again from the store (settings, accounts) and SHALL tell the page; when a launcher runs the console (CON-472, also
under `dalan`), the console SHALL also exit so it is started again. `console accounts add`
and `list` SHALL print the data folder, so a store of another user or folder is easy to see.

#### Scenario: An account added from the command line
- **GIVEN** a running console
- **WHEN** `console accounts add work` runs on the same folder
- **THEN** the next `/api/state` lists `work`

#### Scenario: Restart by hand
- **GIVEN** a console run with `console serve`
- **WHEN** the page posts Restart
- **THEN** it answers with `restarting: false` and the state read again, and the console keeps running

#### Scenario: Restart in the service
- **GIVEN** a console run by `dalan` as a service, beside the site `shop`
- **WHEN** the page posts Restart
- **THEN** the console starts again and `shop` stays online

### Requirement: CON-53 Check for update from the page
Under its launcher (`console start`, also when `dalan` runs it), ⚙︎ Settings → Console SHALL have a **Check for update** button beside Restart. It SHALL run the update of CON-473, show each step live on the button, let the launcher switch with its health check (CON-472), and load the page again with the version now running. Only the owner SHALL reach it, and each run SHALL be audited.

#### Scenario: A new release
- **GIVEN** 2.5.0 runs and the newest release is 2.6.0
- **WHEN** the owner presses Check for update
- **THEN** the button shows checking, the download's percent, the signature check, then "2.5.0 → 2.6.0 · Restarting…"; the launcher switches to 2.6.0 and the page says "Updated: 2.5.0 → 2.6.0"

#### Scenario: Downloaded before
- **GIVEN** 2.6.0 is downloaded and waits while 2.5.0 still runs
- **WHEN** the owner presses Check for update
- **THEN** nothing is downloaded again and the launcher switches to 2.6.0

#### Scenario: Up to date or a failed check
- **WHEN** the release is the version that runs, or its signature or file is wrong
- **THEN** a toast says so and nothing restarts

#### Scenario: Run by hand
- **GIVEN** a console run with `console serve`
- **THEN** the button is not shown and `POST /api/update` answers 409

### Requirement: CON-67 Automatic update only when the console is idle
Under its launcher, ⚙︎ Settings → App SHALL have an **Automatic update** switch (`auto_update`, on by default, audited). When on, the console SHALL check for an update (CON-53) every `auto_update_check` seconds, and SHALL switch to a new version only when the console is idle. When off, nothing SHALL be checked or switched by itself.

#### Scenario: Idle
- **WHEN** no chat works or waits for an answer, no Claude session on the PC is busy, and for `auto_update_quiet` seconds nobody used the page or a terminal and no Claude or Codex terminal printed anything
- **THEN** the console is idle, and a downloaded update is switched to

#### Scenario: Claude is working
- **GIVEN** automatic update is on and a newer release is out
- **WHEN** a chat's Claude is answering, or a Claude session on the PC is busy
- **THEN** the console does not restart; it switches only after all of it has been idle for `auto_update_quiet` seconds

#### Scenario: The owner types
- **GIVEN** a downloaded update waits
- **WHEN** the owner typed in a terminal a minute ago
- **THEN** the old version keeps running, and the button says the update installs when idle

#### Scenario: Switch off
- **WHEN** the owner turns Automatic update off
- **THEN** the console checks nothing by itself, and nothing is switched to until the owner presses Check for update

#### Scenario: Install now
- **GIVEN** a downloaded update waits for an idle console
- **WHEN** the owner presses the button
- **THEN** the launcher switches at once, as in CON-53

### Requirement: CON-468 The console's half of the contract
`console prepare --url <address> --folder <folder> --json` SHALL do the console's half of `dalan console setup` and print JSON. `console start --tunnel` SHALL read the first line of contract 1 from stdin (`docs/CONSOLE-CONTRACT.md`), serve, and print `ready`; it SHALL answer a request only with that line's proof and for that line's host (CON-85, CON-467). When stdin closes it SHALL print `stopped`, free the port and exit with 0.

#### Scenario: Prepare
- **WHEN** `console prepare --url https://mypc.dalans.ir --folder . --json` runs
- **THEN** it prints one JSON object with `v` 1 and the console's port, and the console is on, with `auth dalan` and that address

#### Scenario: May dalan update now
- **WHEN** `dalan` asks, and an update must wait (CON-67)
- **THEN** the console prints the event `busy` with `true`

#### Scenario: dalan is killed
- **WHEN** `dalan run` dies by SIGKILL
- **THEN** the console ends and its port is free within 10 seconds

#### Scenario: The proof stays inside
- **WHEN** the console runs
- **THEN** the proof is in no output, file, command line or environment of it or of a program it starts

#### Scenario: A bad first line
- **WHEN** the first line is not JSON, has another `v`, no `host` or a proof that is not 256 bits, or stdin is closed
- **THEN** the exit code is 2, the port is never taken, and the line is not in the output

#### Scenario: Something is missing on a request
- **WHEN** a request comes to the port with no proof or a wrong one, no `X-Dalan-Auth-Time`, or another forwarded host
- **THEN** it gets 401

#### Scenario: A program below the console
- **WHEN** the console starts a shell or an assistant
- **THEN** that program has neither the contract's stdin nor its stdout

### Requirement: CON-470 A program of its own
`src/Console` SHALL build the program `console` for six systems (`.github/systems.json`). It SHALL know no other program but by the contract (CON-468), and SHALL keep contract v1 with `dalan`. It SHALL keep the data folders, the `DALAN_CONSOLE_*` variables, the browser's keys and the store of the console that was inside `dalan`, so its users keep their data.

#### Scenario: Both tests
- **WHEN** the contract test and all of `tests/console` run with the built file
- **THEN** they pass

### Requirement: CON-471 The local login
Without a gateway the console SHALL let in only a browser on the same computer (`auth local`, its default while no provider and no gateway secret are set). `console open` SHALL turn the console on and give a link that works once, for `open_ttl` seconds (60), and then the cookie. A request that is not plainly from this computer SHALL get 401. One provider SHALL be on at a time.

#### Scenario: Log in without Dalan
- **WHEN** a new user runs `console start` and `console open`
- **THEN** the link, signed and on 127.0.0.1, opens the page; opened again, after 60 seconds or after a restart of the console it gets 401

#### Scenario: A tunnel to the port
- **WHEN** a request with a valid cookie or a new link has an `X-Forwarded-*`, `Forwarded`, `Via` or `X-Dalan-*` header, whatever its value
- **THEN** it gets 401 and no cookie

#### Scenario: Another name or another page
- **WHEN** the `Host` is not `localhost` or `127.0.0.1` (with any port), the peer is not loopback, or `Sec-Fetch-Site` says the request is of another page
- **THEN** it gets 401

#### Scenario: The console moves behind Dalan
- **WHEN** `console prepare --url https://mypc.example …` runs after a local login
- **THEN** the old cookie and a new link open nothing, and `console open` ends with 1 and names the address

### Requirement: CON-473 The console's own update
The program `console` SHALL take its updates from the releases of `github.com/bezzad/console`: `manifest.json` and `manifest.sig` of the latest one, then this system's file from the release of that version. It SHALL install only a newer `x.y.z` that one of its public keys signed, with its own `contract` number and the manifest's SHA-256. It SHALL ask with no token and no name. A pre-release SHALL never reach it.

#### Scenario: A changed file
- **WHEN** the file in the release is not the one of the signed manifest
- **THEN** it is deleted, nothing waits for the launcher, and the page's button says why

#### Scenario: A version that did not start here
- **WHEN** the newest release is the version in `blocked`
- **THEN** it is not downloaded again; a newer one is

#### Scenario: The spare key
- **WHEN** the release is signed with the second key of the program
- **THEN** it is installed like one signed with the first

#### Scenario: A key the program does not know
- **WHEN** the manifest is signed with another key
- **THEN** nothing is downloaded and the page's button says why

## REMOVED Requirements

### Requirement: CON-28 One command sets it up
**Reason**: `dalan console setup` is a command of Dalan; the console's half of it is CON-468.
**Migration**: The rule stays in Dalan's repository.

### Requirement: CON-29 The agent serves the console
**Reason**: How `dalan` runs the console is a rule of Dalan (AGT-38); the console's side is CON-468.
**Migration**: The rule stays in Dalan's repository.
