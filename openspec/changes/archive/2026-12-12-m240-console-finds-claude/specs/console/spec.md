## ADDED Requirements

### Requirement: CON-198 Claude is found outside the service's PATH, and a start error names what is missing
When the `claude` setting and PATH have no Claude, the console SHALL look in `~/.local/bin`, `~/.claude/local` and the
install folders of CON-81, and SHALL put the found file's folder first on that Claude's PATH. A chat that cannot start
SHALL say which part is missing: "the claude program was not found" or "the folder … does not exist", never the
system's bare error. A general chat (CON-181) SHALL need no folder of the owner's: its own folder is made again when
it is gone.

#### Scenario: Claude installed by the native installer, console started by systemd
- **GIVEN** `claude` is only in `~/.local/bin`, not on the console's PATH
- **WHEN** the owner sends a message
- **THEN** Claude runs, with `~/.local/bin` first on its PATH

#### Scenario: No Claude anywhere
- **WHEN** the owner opens a chat and no Claude can be found
- **THEN** the error says the claude program was not found, and how to install it
