# delivery Specification

## Purpose
Defines how a change of the console reaches its users: the checks of a pull request, the merge, the version, the signed release and the test of a real update.

## Requirements

### Requirement: CI-01 Checks start by themselves
Every pull request to `main` SHALL start `pr-checks` by itself, with no step for the owner: the specs and scripts, and by what the change touches the .NET tests, the build of the six files, the contract test, all of `tests/console`, the page tests and the browser tests. A run by hand SHALL run everything. The job **Result** SHALL be green only when every part that ran is green.

#### Scenario: Only documents
- **WHEN** a pull request changes only `docs/`
- **THEN** the program is not built, and Result is green after the specs, the scripts and the secret scan

#### Scenario: The program changes
- **WHEN** a pull request changes `src/Console/Api.cs`
- **THEN** the six files are built and every test of the program runs on them

### Requirement: CI-02 Merge only on green
`scripts/pr-merge.sh <pr>` SHALL merge only when the newest `pr-checks` run of the pull request's head commit ended green, and SHALL pin the merge to that commit. A run that failed, was cancelled, was skipped, is missing or is not finished SHALL stop the merge.

#### Scenario: A newer commit
- **WHEN** the head changes after the checks were read
- **THEN** GitHub refuses the merge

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

### Requirement: CI-04 A signed release by itself
A merge to `main` that changes the program SHALL make a release by itself: the six files, `manifest.json` (version, contract, SHA-256 of each file) and `manifest.sig`. It SHALL be a draft until GitHub has every file with the right hash. It SHALL be signed only with a key the program knows; the private key SHALL be read from the environment `production` by the job that signs, and by nothing else.

#### Scenario: A file is missing
- **WHEN** one of the files did not upload
- **THEN** the release stays a draft, and the run fails

#### Scenario: Another key
- **WHEN** the secret holds a key whose public half is not in the program
- **THEN** nothing is signed or published

### Requirement: CI-05 Versions
`deploy/version.sh` SHALL give each commit of `main` its version: the commit that writes `src/VERSION` starts that `x.y.0`, and each later commit that changes the program in `src/` adds one to `y`. A release SHALL be higher than the last full release; a version that is out SHALL not be made again.

#### Scenario: The start
- **WHEN** `src/VERSION` says 2.230
- **THEN** that commit is v2.230.0, and the next change of the program is v2.231.0

#### Scenario: Only documents
- **WHEN** a commit changes only `.md` files
- **THEN** the version stays and there is no release

### Requirement: CI-06 Every rule has a test
`scripts/check-rules.sh` SHALL fail when a rule in `openspec/specs/` has no test that names its ID.

#### Scenario: A rule with no test
- **WHEN** a requirement `CON-999` is added with no test
- **THEN** the script fails and names it

### Requirement: CI-07 No secret in the repository
Every pull request SHALL be scanned with gitleaks, over the whole history. `CONSOLE_SIGNING_KEY` SHALL be the only secret, no workflow of a pull request SHALL see it, and no workflow SHALL know a server.

#### Scenario: A second secret
- **WHEN** a workflow reads another secret, or a job other than the signing one reads this one
- **THEN** the script tests fail

### Requirement: CI-08 The release before updates to the new one
After each release CI SHALL start the file of the release before in an empty home, on every system whose file runs there, press Check for update, and find the new version running with the same data.

#### Scenario: A real update
- **WHEN** v2.231.0 is out after v2.230.0
- **THEN** the console of 2.230.0 downloads it from GitHub, its launcher switches to it, and the page of the new one answers

### Requirement: CI-09 No source of another repository
No workflow and no script here SHALL read the repository of Dalan, with or without a login: checks and releases SHALL work when it is private.

#### Scenario: It is fetched again
- **WHEN** a workflow or a script names that repository, or a workflow checks out another repository
- **THEN** the script tests fail and name the file

### Requirement: CI-10 One failure does not stop a release
A release SHALL try the upload of a built file once more when it failed, without a new build. A system whose file is still missing SHALL be built once more on its fallback image. A build for macOS SHALL link with Xcode 26 or later, and SHALL fail when the machine has only an older one. A pull request that changes how the program is built SHALL build it on every fallback image that is not the main one. A second failure SHALL fail the run.

#### Scenario: The network fails at the upload
- **WHEN** the file is built and its first upload fails
- **THEN** the same file is uploaded again, and the release goes on

#### Scenario: The fallback has an old default Xcode
- **WHEN** the default Xcode of the machine is 16.4 and Xcode 26.3 is there too
- **THEN** the program is linked with 26.3

#### Scenario: Only an old Xcode
- **WHEN** the machine has no Xcode 26 or later
- **THEN** the build fails and says why
