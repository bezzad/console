## ADDED Requirements

### Requirement: CON-487 The program carries its list of changes
A build SHALL embed the list of the console's changes as `static/changelog.json`, newest first: for each change its day, its
title, a fix mark, and the console's version when it is known (never a made-up one). The changes before this repository SHALL
come from `docs/OLD-CHANGES.md`, and each later one from the git history of `main`, one for each version, with no person
writing it. A title SHALL NOT name the owner's account or the AI helper. A build from a history that is not whole SHALL fail.

#### Scenario: A new release
- **WHEN** a commit that changes the program is merged to `main`
- **THEN** its release holds that change as the first one of the list, with its own version

#### Scenario: A change with no version
- **GIVEN** an old change that no version is known for
- **THEN** the list shows it with its day only

### Requirement: CON-488 The Changes page of Settings
Settings SHALL have a row "Changes" that opens a page of the list of CON-487: for each change its title (English, left to
right in both languages), its day in the page's calendar and digits, its version when it has one, and a "Fix" mark. The page
SHALL show 30 changes and a button for the next ones, fit a screen 320px wide in Persian and English, light and dark, and
ask no other host.

#### Scenario: A long list
- **GIVEN** 70 changes
- **WHEN** the owner opens Settings, then Changes
- **THEN** the 30 newest show, and the button adds the next 30, then the last 10

## MODIFIED Requirements

### Requirement: CON-158 Settings as in the approved design
Settings SHALL have one title, its menu SHALL start at General (then AI accounts, Models, Token history, Memory,
Plugins, Devices, Network, Appearance, Language, Console, Changes), Updates SHALL be inside Console, Devices SHALL show the real ways to add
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
