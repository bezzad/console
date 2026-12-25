## ADDED Requirements

### Requirement: CON-158 Settings as in the approved design
Settings SHALL have one title, its menu SHALL start at General (then AI accounts, Models, Token history, Memory,
Plugins, Devices, Appearance, Language, Console), Updates SHALL be inside Console, Devices SHALL show the real ways to add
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

## MODIFIED Requirements

### Requirement: CON-78 Settings is one list
⚙︎ Settings SHALL be one list, like a phone's, where nothing folds: the menu of CON-158, then Sign out (CON-80). A row
with › SHALL open its own page at `#settings/<page>` with a back button on a phone (beside the menu on a computer); the
browser's back SHALL come back to the list. A page's on/off settings SHALL change on that page itself. The default
account SHALL be picked in AI accounts and shown as that row's value.

#### Scenario: Find a setting
- **WHEN** the owner opens ⚙︎ Settings on a phone
- **THEN** the menu, General first, and Sign out are in one short list, and nothing is folded

#### Scenario: Open a page and come back
- **WHEN** the owner taps Models
- **THEN** the Models page opens with its title and a back button, at `#settings/models`
- **AND** the back button, or the browser's back, shows the list again

#### Scenario: Make an account the default
- **WHEN** the owner picks an account that is not the default in AI accounts
- **THEN** it becomes the default of new sessions and the AI accounts row shows its name
