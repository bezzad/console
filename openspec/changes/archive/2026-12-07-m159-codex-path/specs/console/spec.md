## ADDED Requirements

### Requirement: CON-81 Codex is found outside the service's PATH
When the `codex` setting and PATH have no Codex, the console SHALL look in the usual install folders (npm prefix,
`~/.npm-global/bin`, `~/.local/bin`, nvm, fnm, Volta, Bun, pnpm, Homebrew, `/usr/local/bin`, `/snap/bin`). A file
found there SHALL be saved as the `codex` setting and audited (`codex_found`). Every Codex process SHALL get that
file's folder first on its PATH, so `node` of the same install is found.

#### Scenario: Codex installed by npm with its own prefix
- **GIVEN** `codex` is only in `~/.npm-global/bin`, not on the console's PATH
- **WHEN** the owner opens the page
- **THEN** Codex is in the engine list, the path is saved and audited, and a Codex turn runs it with
  `~/.npm-global/bin` first on PATH

#### Scenario: The saved file is gone
- **GIVEN** the saved `codex` path no longer exists
- **WHEN** the page asks which engines there are
- **THEN** the console searches PATH and the install folders again
