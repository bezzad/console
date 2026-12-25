## ADDED Requirements

### Requirement: CON-363 A network log
The console SHALL write every network step with its time to `network.log` in the console folder. A line SHALL never
hold a link, UUID, key, password or full host: only the kind, a masked host and the port. The file SHALL turn over at
`network_log_kb`, keeping `network_log_files` files. Settings › Network SHALL show its last `network_log_lines` lines
with Reload and Copy.

#### Scenario: A crash is in the log
- **WHEN** sing-box ends by itself
- **THEN** the log has its start (kind, masked host, port), its last words with the server and password masked, and its exit code, each with the time

#### Scenario: The file turns over
- **WHEN** the log reaches `network_log_kb`
- **THEN** it moves to `network.log.1` and the oldest file goes, at most `network_log_files` files

### Requirement: CON-364 The network never locks the console
No network request SHALL wait for another network action for more than a few seconds. Installs and SSH setups SHALL
hold no lock and a status read SHALL take none, so Stop, Use and New work during an install or a retry. Stopping
sing-box and the console's own exit SHALL never wait on each other. The page SHALL give up on an answer after 20
seconds and say so.

#### Scenario: No answer
- **WHEN** a status read gets no answer
- **THEN** the page says "Console not answering", not Offline, and asks again

#### Scenario: Add while a route runs
- **WHEN** the owner adds a connection while another one runs
- **THEN** the old sing-box stops, the new one starts, and every following request answers at once

#### Scenario: Stop during a server install
- **WHEN** the owner presses Stop while an SSH setup installs
- **THEN** the route is Off at once and the install goes on; a second setup is refused with "an install is running"

### Requirement: CON-365 An error says its cause
A sing-box refusal SHALL show sing-box's own last line with the server, id, keys and path masked ("sing-box did not
accept this config: …"). A failed server install step SHALL name its step and error. VMess or VLESS over TCP with
V2Ray's fake HTTP header SHALL be refused as a transport sing-box cannot run. No error SHALL blame the sing-box
installation when the cause is elsewhere.

#### Scenario: A refused config
- **WHEN** sing-box's check refuses a new connection
- **THEN** the toast says sing-box did not accept it, with sing-box's reason, and the old route stays

### Requirement: CON-366 A route that keeps crashing stops
When sing-box ends by itself, or cannot start, `network_crashes` times in a row with no passed check, the console SHALL
stop the route, closed, with no more tries, and the page SHALL show a red "Stopped" with the count, the exit code and
sing-box's cleaned last line. Reset or Use SHALL start it again from zero. This bounds CON-359.

#### Scenario: A link sing-box cannot hold
- **GIVEN** `network_crashes` is 5
- **WHEN** sing-box ends at each start
- **THEN** after the fifth end the status is Stopped with the reason, and no sixth start runs until Reset

### Requirement: CON-367 A visible SSH setup
Before approval the SSH plan SHALL say what is installed (a VLESS Reality server with sing-box), where (its folder,
service and port), how long it takes and that nothing else changes. While it runs, the page SHALL show each step's
state and the install's last output lines. A failed step SHALL show its reason and the error's name.

#### Scenario: GitHub refuses the download
- **WHEN** the server gets HTTP 403 for the sing-box release
- **THEN** the download step is failed with "The server could not download or verify sing-box from GitHub (HTTPError 403)"
