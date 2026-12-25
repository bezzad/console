## ADDED Requirements

### Requirement: CON-338 Network for online engines
Settings SHALL offer Off, System proxy, V2Ray and SSH. Only Claude Code, Codex and account usage reads SHALL take the selected loopback proxy. The configuration and console SSH key SHALL stay in the sealed store. No API read, log or error SHALL expose them or the password.

#### Scenario: Change the connection
- **WHEN** the owner enables a proxy
- **THEN** new online processes and quota reads use it while the terminal, local models, system settings and Dalan connections stay unchanged

#### Scenario: Import a profile
- **WHEN** the owner pastes a vless, vmess, trojan or ss link or JSON, or scans a QR with the browser
- **THEN** only a supported outbound can run with a console-controlled listener on 127.0.0.1
- **AND** invalid input leaves the existing connection intact

### Requirement: CON-339 Explicit sing-box installation
The console SHALL check for sing-box locally and offer an install or update only by user action. It SHALL use the latest official stable GitHub release for the OS and CPU, verify its SHA-256, extract only the binary in the console folder without elevation and check its version by running it.

#### Scenario: Missing or broken download
- **WHEN** a dependency is missing or a download fails verification
- **THEN** opening Network downloads nothing and an unsuccessful installation keeps the previous program intact

### Requirement: CON-340 Confirmed SSH setup
The console SHALL pin the server host key and use a password from a dialog only once in memory. It SHALL inspect Debian or Ubuntu with systemd before showing the planned changes and require confirmation before making any.

#### Scenario: Cancel or unsupported host
- **WHEN** login fails, the host is unsupported or the user cancels
- **THEN** the server receives no changes

#### Scenario: Set up a server
- **WHEN** the user confirms the inspected server and plan
- **THEN** the console installs sing-box with VLESS and Reality, connects with the resulting profile and uses its own key for later SSH access

### Requirement: CON-341 Connection checks and recovery
The console SHALL check the active route roughly every ten seconds and show green, orange or red status in Settings and the header.

#### Scenario: Lost connection
- **WHEN** checks fail repeatedly
- **THEN** automatic resets back off until success and manual Reset can retry immediately

## MODIFIED Requirements
### Requirement: CON-158 Settings as in the approved design
Settings SHALL have one title, its menu SHALL start at General (then AI accounts, Models, Token history, Memory,
Plugins, Devices, Network, Appearance, Language, Console), Updates SHALL be inside Console, Devices SHALL show the real ways to add
a device, and on a computer the menu and one page SHALL sit side by side. The Settings tab SHALL always open the app's
settings, never a project's; a project's own settings SHALL open from its gear in the Projects tab, and New project SHALL
open the form.

#### Scenario: One title
- **WHEN** the owner opens Settings
- **THEN** the page has one title and General is the first group

#### Scenario: Side by side on a computer
- **WHEN** the owner opens Settings on a computer from inside a project's chat
- **THEN** the menu and General sit side by side, General marked as open, no back button, and no project's settings

#### Scenario: A project's gear
- **WHEN** the owner presses a project's gear in the Projects tab
- **THEN** Projects opens at that project, its icon button focused

