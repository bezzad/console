## MODIFIED Requirements

### Requirement: CON-345 Several network connections
Settings › Network SHALL keep a list of connections (name, type V2Ray, SSH or System proxy, state) with New, Edit, Delete and Use. At most one SHALL be the active route of Claude Code, Codex and usage reads, none means Off. Only a positive `network_profiles` SHALL limit the list. Zero (default) means unlimited. Hosts in `network_direct` (default `dalanet.ir,dalans.ir`) SHALL never use the route.

#### Scenario: Add and switch
- **WHEN** the owner adds a second connection and it passes its check
- **THEN** it becomes the active route and the first one stays in the list, ready to Use again

#### Scenario: Delete the active connection
- **WHEN** the owner deletes the active connection and confirms
- **THEN** the route turns Off and no other connection is changed

#### Scenario: Limit
- **WHEN** a positive limit is configured and the list already holds `network_profiles` connections
- **THEN** a new one is refused with a clear reason and nothing changes

#### Scenario: Earlier connection
- **WHEN** the console starts with the single connection of m327
- **THEN** it shows as one connection in the list, active when it was in use

### Requirement: CON-355 The network page follows the settings design
Settings › Network SHALL be boxes of rows like Devices: the status row, the connections box (a head row with Test ping and New and no count, then one row per connection, then the scope note) and the program row. Every row and note SHALL have the box's own padding, and dividers SHALL run edge to edge only between rows. Spacing SHALL use the console's tokens.

#### Scenario: Phone
- **WHEN** the page opens at 320 px
- **THEN** no text touches a box edge, the rows keep one padding and nothing scrolls sideways

#### Scenario: No connections
- **WHEN** the list is empty
- **THEN** one padded line says so inside the connections box

### Requirement: CON-357 Live install steps
An SSH setup SHALL show its steps in the page: connect to the server, sign in, download, install, start the service and test the connection. The local sing-box button SHALL show download and install with outcomes in the log. Each step SHALL be waiting, running, done or failed, and a failed step SHALL give its reason in words. A password SHALL never be shown, sent back or saved in a step.

#### Scenario: Install runs
- **WHEN** the owner approves the plan
- **THEN** the steps move from waiting to running to done as the server reports them

#### Scenario: A step fails
- **WHEN** an SSH step fails
- **THEN** it shows as failed with its reason, the steps after it stay waiting and Close leaves the list

### Requirement: CON-368 Each connection shows its kind
Settings › Network SHALL show an icon by each connection’s name and below it a small label of its kind: VLESS, VMess,
Trojan, Shadowsocks, JSON (an imported JSON config), SSH or System proxy. The console SHALL send only the kind, never
the server, the link or a key. An icon SHALL be drawn in the page (rule 7) and the label SHALL say the kind in words.

#### Scenario: A freely named connection
- **WHEN** the owner names a VLESS link "Office"
- **THEN** its row shows the VLESS icon and the label "VLESS" below "Office"

## ADDED Requirements

### Requirement: CON-424 Stable connection rows
Each connection SHALL place kind, ping and state in one wrapping group below the name. Head actions SHALL share a centre line where they fit and wrap as buttons. The list SHALL accept more than ten entries by default.

#### Scenario: Phone
- **WHEN** an active and idle connection have different name lengths
- **THEN** their badge groups share the same starting edge and the header has no count

### Requirement: CON-425 Clear network logs
The console SHALL ask in its dialog before removing the current and rotated network logs and writing a timestamped log cleared entry.

#### Scenario: Read after clearing
- **WHEN** the owner confirms and reloads the report
- **THEN** no older line returns

### Requirement: CON-426 Local program progress
A local sing-box install or update SHALL show its step on its own button at once, with the download's percent when the size is known, and no panel elsewhere on the page. A page opened during a run SHALL show the same progress. Each step and the outcome SHALL be in the network log. A download that brings no data for `network_stall_timeout` (30 s) or an install longer than `network_install_timeout` SHALL end with a named reason in a toast and in the log.

#### Scenario: Update runs
- **WHEN** the owner presses Update
- **THEN** the disabled button says Downloading with its percent, then Installing, and no panel opens in Connections

#### Scenario: Download stalls
- **WHEN** GitHub sends nothing for `network_stall_timeout` seconds
- **THEN** the update ends, the button is ready again and the log says it stalled and after how long

#### Scenario: Page opened again
- **WHEN** the page is loaded again while the update runs
- **THEN** the button shows the running step
