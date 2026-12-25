## ADDED Requirements

### Requirement: CON-78 Settings is one list
⚙︎ Settings SHALL be one list, like a phone's, where nothing folds: the AI accounts on top, then the groups **AI**,
**App** and **Appearance** (CON-79), then Sign out (CON-80). A tap on an account SHALL make it the default. A row with ›
SHALL open its own page at `#settings/<page>` with a back button; the browser's back SHALL come back to the list. On/off
settings and the language SHALL change in the list itself.

#### Scenario: Find a setting
- **WHEN** the owner opens ⚙︎ Settings on a phone
- **THEN** the accounts, the AI, App and Appearance groups and Sign out are in one short list, and nothing is folded

#### Scenario: Open a page and come back
- **WHEN** the owner taps Models
- **THEN** the Models page opens with its title and a back button, at `#settings/models`
- **AND** the back button, or the browser's back, shows the list again

#### Scenario: Make an account the default
- **WHEN** the owner taps an account that is not the default
- **THEN** it becomes the default of new sessions and gets the tick

### Requirement: CON-79 Light, Dark or System theme
The theme SHALL be Light, Dark or System, three small pictures of the page in Appearance. System SHALL follow the
device and SHALL be the start value. The pick SHALL be kept on this device.

#### Scenario: System
- **GIVEN** the theme is Dark
- **WHEN** the owner picks System on a phone in light mode
- **THEN** the page turns light, and turns dark when the phone does

### Requirement: CON-80 Sign out
Settings SHALL end with Sign out. After a question it SHALL end the console's login cookie (`POST /api/logout`,
audited), remove what the page keeps on this device (its settings, drafts, the app's cache and service worker), and
SHALL go to Dalan's `/.dalan/logout`, which ends the passkey login, so the next visit needs the passkey again. Behind
another gateway (`auth proxy`) it SHALL load the page again. Accounts, sessions and the memory SHALL stay on the PC.

#### Scenario: Sign out on a shared phone
- **WHEN** the owner taps Sign out and agrees
- **THEN** the console's cookie is gone, this device keeps no console data, and the next visit asks for the passkey

#### Scenario: Changed mind
- **WHEN** the owner taps Sign out and cancels
- **THEN** nothing changes

## MODIFIED Requirements

### Requirement: CON-47 App settings live in Settings → App
The console's top bar SHALL NOT have a language or theme button. ⚙︎ Settings (CON-78) SHALL hold every setting of the page itself: in App the language (Persian or English), the names under the bottom tab icons and the sessions outside the allowed folders; in Appearance the theme (CON-79). Each is kept on this device. No other place repeats them.

#### Scenario: Change the language
- **GIVEN** the console in Persian
- **WHEN** the owner picks English in Settings → App → Language
- **THEN** the page is drawn again in English, left to right, and stays English after a reload

#### Scenario: Change the theme
- **WHEN** the owner picks Dark in Settings → Appearance
- **THEN** the page turns dark and stays dark after a reload

#### Scenario: A quiet top bar
- **WHEN** any view of the console is open
- **THEN** the top bar has the name, the usage and the settings button, and no language or theme button

### Requirement: CON-67 Automatic update only when the console is idle
Under the agent's launcher, ⚙︎ Settings → App SHALL have an **Automatic update** switch (`auto_update`, on by default, audited). When on, the console SHALL check for an update (CON-53) every `auto_update_check` seconds, and the agent SHALL switch to a new version (CON-53 or AGT-26) only when the console is idle. When off, nothing SHALL be checked or switched by itself.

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
- **THEN** the agent keeps running the old version, and the button says the update installs when idle

#### Scenario: Switch off
- **WHEN** the owner turns Automatic update off
- **THEN** the console checks nothing by itself, and an update the server offers is not switched to until the owner presses Check for update

#### Scenario: Install now
- **GIVEN** a downloaded update waits for an idle console
- **WHEN** the owner presses the button
- **THEN** the agent switches at once, as in CON-53

## RENAMED Requirements

- FROM: `### Requirement: CON-47 App settings live in Settings → General`
- TO: `### Requirement: CON-47 App settings live in Settings → App`
