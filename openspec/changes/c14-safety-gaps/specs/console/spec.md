## ADDED Requirements

### Requirement: CON-20 Never root or elevated
The console SHALL refuse to run as root on Linux and macOS, and in an elevated process on Windows, with a message to run it as the normal user. It SHALL open no port and no shell then, and SHALL change no file. No setting or variable SHALL turn this off.

#### Scenario: Root
- **WHEN** the console starts with user id 0
- **THEN** it stops with that message and starts nothing

#### Scenario: Run as administrator
- **WHEN** the console starts in an elevated Windows process
- **THEN** it stops with that message and starts nothing

### Requirement: CON-24 Each attack has a test
The console SHALL have a test for each of these, one that fails without the protection: path traversal, XSS in the chat output, each way in alone without its proof, the CSP, the cookie flags, replay of a one-time link or token, and a secret outside the sealed store. A file that must hold a secret in the clear SHALL be named in the user guide.

#### Scenario: A protection is removed
- **WHEN** a change removes one of these protections
- **THEN** a test fails

### Requirement: CON-05 A stopped write and a newer store
A file of the console folder SHALL be written to a temporary file, flushed, then renamed over the old one. A temporary file left by a stopped write SHALL be removed at the next start, once the port is the console's (CON-469). One whose writer's process id still runs SHALL stay, and so SHALL a file that the console did not make. A store of a newer version SHALL stop the console with a message to update, and SHALL not be changed.

#### Scenario: Power cut
- **GIVEN** a write stopped after the temporary file was made
- **WHEN** the console starts
- **THEN** it opens the last whole store and removes the temporary file

#### Scenario: A writer at work
- **GIVEN** a temporary file of a CLI command that still runs
- **WHEN** the console starts
- **THEN** the file stays

#### Scenario: A newer store
- **WHEN** the store has a higher version than the program knows
- **THEN** the console stops with that message and the store is as before

### Requirement: CON-06 Uninstall
`console uninstall` SHALL show what it will remove and ask first. Then it SHALL remove the console folder with its key, the uploads and the console's own versions. It SHALL ask separately for the general chats, the AI Gateway's chat folders and the handed files. It SHALL remove only what the console made, never a project or Claude's or Codex's own folders.

#### Scenario: Uninstall
- **WHEN** the owner runs `console uninstall` and confirms
- **THEN** the console folder and its key are gone, and the projects and Claude's own folder are as before

#### Scenario: A folder with other files
- **GIVEN** `DALAN_CONSOLE_HOME` names a folder that also holds a file of the owner
- **WHEN** the owner uninstalls
- **THEN** that file and the folder stay

#### Scenario: Any other answer
- **WHEN** the owner answers with anything but the whole word `yes`
- **THEN** nothing is removed

#### Scenario: A console runs
- **WHEN** the owner uninstalls while a console runs
- **THEN** the command says so and removes nothing
