# console

A web page for AI chat and a terminal on the user's own computer, as one Native AOT program. It listens on loopback only. Other
programs may carry it to a phone; Dalan is one of them, and knows the console only through `docs/CONSOLE-CONTRACT.md`.

## Git: a pull request to `main`

**Every change is a branch and a PR to `main`.** There is no `develop` here: a general rule that says "push to develop" does not
hold in this repository. Never push to `main`.

Read first:
- `docs/CONSOLE.md`: user guide, commands, settings, security, endpoints.
- `docs/CONSOLE-CONTRACT.md`: the contract with `dalan`. `docs/CONSOLE-UI.md`: the screens.
- `src/Console/README.md`: the code and the data.
- `openspec/specs/`: the rules now. `openspec/changes/`: work in progress.

@docs/UI.md

## Commands

```bash
bash scripts/build.sh console-out linux-x64          # the program, one Native AOT file (needs clang)
dotnet test --solution Console.slnx -c Release       # .NET tests (SDK of global.json)
bash tests/contract/get_dalan.sh dalan-out linux-x64  # the pinned, ready-made dalan of the tests (docs/CONSOLE-CONTRACT.md)
bash tests/contract/console_contract.sh dalan-out/dalan console-out/console
DALAN_BIN=$PWD/dalan-out/dalan CONSOLE_BIN=$PWD/console-out/console tests/console/run   # black-box, a fake claude; never root
node --test "tests/page/*.test.ts"
(cd tests/browser && npm ci && npx playwright test)
bash scripts/check-rules.sh                          # every rule of the specs has a test
npx --yes @fission-ai/openspec@2.1.0 validate --all --strict
bash scripts/pr-merge.sh <pr>                        # merge, only when pr-checks of the head commit is green
```

## Layout

```
src/Console/         the program; web/ is its page, ui/ the shared tokens; src/VERSION starts a version
tests/               Console.Tests (.NET), console (black-box), contract, browser, page, delivery
scripts/, deploy/    build, merge, sign and publish; deploy/version.sh gives a commit its version
openspec/            rules and changes; docs/OLD-CHANGES.md is the time before this repository
```

## Rules

1. Smallest thing that works. No package in the program: only the .NET base library (CON-01). Warnings are errors.
2. **Security first.** The console gives a terminal. No request gets in without the lock, not for a moment: loopback only, the
   proof, the host and the passkey's time on every request, and anything unknown is refused (CON-26, CON-85, CON-467, CON-468,
   CON-471). A change of `Auth.cs`, `Http.cs` or `Tunnel.cs` needs a test that tries to get in. The one exception is the AI
   Gateway's own port: any program on this computer may call its API while it is on, and nothing else (CON-544).
3. Never raise the version of the store or rename a data folder, a `DALAN_CONSOLE_*` variable or a browser key: a user would lose
   data, and the version before could not start again.
4. Limits, times and sizes are settings, never written in the code. List each new one in the pull request.
5. The page loads nothing from another host. No bare text link (docs/UI.md). Persian and English, both themes, 320px.
6. Spec first: change the rule in an OpenSpec change, write the failing test with the rule ID, then the code. Archive the change
   when it is merged. New changes are named `c<number>-<name>`; `m…` are Dalan's old ones.
7. Tests use only fakes for accounts. Never print or commit a token or a key. `CONSOLE_SIGNING_KEY` in the environment
   `production` is the only secret here, and only the release reads it.
8. Never build or test on the owner's PC: push the branch and open a PR. `pr-checks` starts by itself and runs what the change
   needs. If it fails, fix and push. When it is green, review the whole diff, look at the pictures of `ui-test`, and merge it
   yourself with `scripts/pr-merge.sh <pr>`. No step may need the owner (CI-01, CI-02).
9. A merge that changes `src/` makes a release by itself (CI-04, CI-05): six files, signed, a draft until all are there, then a
   test on every system that the release before updates to it (CI-08). Check that it ends green.
10. A change of the contract goes to Dalan's copy too, and keeps the other side working: a new field is optional, an old one stays.
11. Always the latest stable version of a tool; check the real version.
12. Keep docs short and current.

## Working with the owner

A senior .NET developer who mostly reviews. Not a native English speaker: short, simple English. Show a short plan before a big
change and ask one question at a time. Do not guess on anything hard to undo. No signature line of an AI in commits, pull
requests or comments.
