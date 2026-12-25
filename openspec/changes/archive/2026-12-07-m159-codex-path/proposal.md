# m159: the console finds Codex outside the service's PATH

## Why
Owner (2026-12-07): a friend has Codex on his PC, but the console's engine list does not show it. The console runs
under systemd, whose PATH misses npm, nvm and similar install folders, so `codex` is not found.

## What changes
- CON-81: when `codex` is not on PATH, the console looks in the usual install folders (npm prefix from `~/.npmrc`,
  `~/.npm-global`, `~/.local/bin`, nvm, fnm, Volta, Bun, pnpm, Homebrew, `/usr/local/bin`, `/snap/bin`). A file found
  there is saved as the `codex` setting and audited (`codex_found`). Every Codex process gets that file's folder first
  on PATH, so `node` from the same install is found too.

## Not changing
- No new setting: the existing `codex` setting keeps the path.
