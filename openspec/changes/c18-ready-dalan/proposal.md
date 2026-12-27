## Why

`pr-checks` builds the `dalan` of the contract test from the source of `bezzad/Dalan`, read without a login. That repository
becomes private, and then no pull request of this one could pass. A token for it would be a second secret here (CI-07).

## What Changes

- The same `dalan` (the pinned commit with `dalan.patch`) is ready-made: five programs in a pre-release of this repository, built
  once by GitHub's machines, their SHA-256 in `tests/contract/dalan-files`. `pr-checks` downloads and checks them (CI-03).
- A test fails when a workflow or a script reads the Dalan repository again (CI-09).
- `docs/CONSOLE-CONTRACT.md` says how to renew them.

Other ways, and why not:

- **The published `dalan` of dalanet.ir.** Its download door has only the newest version, so none can be pinned. It runs only a
  console signed with the release key, and its `dalan console setup` asks the console inside it, so the tests would need a way
  around its signature check and would prove less.
- **A token or a deploy key for Dalan.** A second secret in a public repository, which no pull request of a stranger may see.
- **Only a fake `dalan`.** It proves nothing about the real one.

A pre-release is never a version of the console: the updater asks only `releases/latest` (which skips a pre-release) and
`download/v<version>` with a signed manifest, `scripts/release-plan.sh` counts only full releases named `v<x.y.z>`, and
`deploy/version.sh` reads the commits of `main` and no tag.

## Impact

- `tests/contract`, `tests/delivery`, `pr-checks.yml`, the documents. The program does not change: no release.
