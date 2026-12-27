## MODIFIED Requirements

### Requirement: CI-03 The contract with one fixed dalan
Every change of the program SHALL be tested against the real `dalan`, built from the one Dalan commit that `tests/contract/dalan-commit` names with `tests/contract/dalan.patch`, on every system whose file runs on its CI machine. The programs SHALL come ready-made from a pre-release of this repository, and SHALL run only when their SHA-256 is the one in `tests/contract/dalan-files`. That pre-release SHALL never be the latest one, nor count as a version of the console.

#### Scenario: The contract
- **WHEN** `dalan run` starts the built console
- **THEN** a visitor with the proof, the host and the passkey's time is answered, any other gets 401, and no console is left when `dalan` is killed

#### Scenario: Another file
- **WHEN** the downloaded program has another SHA-256
- **THEN** it is deleted, it never runs, and the check fails

#### Scenario: A new commit without new programs
- **WHEN** `dalan-commit` or `dalan.patch` changes and `dalan-files` does not
- **THEN** the script tests fail

#### Scenario: The next release
- **WHEN** the pre-release of these programs is the newest one of the repository
- **THEN** the updater and the next version of the console do not see it

## ADDED Requirements

### Requirement: CI-09 No source of another repository
No workflow and no script here SHALL read the repository of Dalan, with or without a login: checks and releases SHALL work when it is private.

#### Scenario: It is fetched again
- **WHEN** a workflow or a script names that repository, or a workflow checks out another repository
- **THEN** the script tests fail and name the file
