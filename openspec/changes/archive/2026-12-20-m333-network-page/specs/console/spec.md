## ADDED Requirements

### Requirement: CON-355 The network page follows the settings design
Settings › Network SHALL be boxes of rows like Devices: the status row, the connections box (a head row with the count and New, then one row per connection, then the scope note) and the program row. Every row and note SHALL have the box's own padding, and dividers SHALL run edge to edge only between rows. Spacing SHALL use the console's tokens.

#### Scenario: Phone
- **WHEN** the page opens at 320 px
- **THEN** no text touches a box edge, the rows keep one padding and nothing scrolls sideways

#### Scenario: No connections
- **WHEN** the list is empty
- **THEN** one padded line says so inside the connections box

### Requirement: CON-356 New connection opens inside the page
New and Edit SHALL show their form inside the connections box, never in a modal. The SSH questions (server key, password, plan) SHALL also stand inside the page. While one is open, New SHALL be off.

#### Scenario: New connection
- **WHEN** the owner presses New
- **THEN** the form opens in the page and no dialog opens

#### Scenario: Cancel
- **WHEN** the owner cancels an SSH question
- **THEN** the form closes, the server is not changed and no password is kept

### Requirement: CON-357 Live install steps
An SSH setup SHALL show its steps in the page: connect to the server, sign in, download, install, start the service and test the connection. The sing-box install SHALL show download and install. Each step SHALL be waiting, running, done or failed, and a failed step SHALL give its reason in words. A password SHALL never be shown, sent back or saved in a step.

#### Scenario: Install runs
- **WHEN** the owner approves the plan
- **THEN** the steps move from waiting to running to done as the server reports them

#### Scenario: A step fails
- **WHEN** a step fails
- **THEN** it shows as failed with its reason, the steps after it stay waiting and Close leaves the list
