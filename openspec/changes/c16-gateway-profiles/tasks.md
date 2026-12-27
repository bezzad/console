The owner said yes to the proposal on 2026-12-27. Each part is one thread and one or more pull requests, green alone. Until part H the
code is not reachable: `profile` stays an unknown field while the hidden setting `gateway_profiles_ready` is false; H removes that setting. For each rule the failing test comes first, in
the same pull request as its code. Fakes only, never an account. Check again that the IDs are free before each merge.

```
A contract and fakes ──► B profiles, door ──► E run, queue, chat ──► H docs, release, live test
                    ├──► C gate ───────────►┘          ▲              ▲
                    └──► D cage, network, stop ────────┘              │
                         B ──► F CLI, G Settings ─────────────────────┘
```

A is first. B, C and D can go at the same time (B: `Gateway*.cs`, `Profiles.cs`; C: `ToolGate.cs`; D: `Cage.cs`, `ProfileCheck.cs`). E needs B, C and D. F and G need B and can go at the same time. H needs all.

## A. Contract and fakes

- [x] A.1 `docs/AI-GATEWAY.md`: `profile`, the new codes, the two reads, marked "not released" (design 2)
- [x] A.2 `fake-claude`: ask over the permission protocol and obey the answer; run a command and a sub-agent; start MCP servers; read `CLAUDE_ENV_FILE`. Modes with a fault: does not ask, asks too late, loads project settings
- [x] A.3 A fake internal server, a fake proxy, a fake bus with a keyring service, and a child that detaches itself
- [x] A.4 `pr-checks`: `bubblewrap`, `xdg-dbus-proxy` and the AppArmor profile on the Linux jobs, x64 and arm64

## B. Backend: profiles and the door (CON-522, CON-523, CON-524, CON-525, CON-537)

- [ ] B.1 `Profiles.cs`: the fields, their checks, the optional store section; a test with the version before
- [ ] B.2 The field `profile`, the codes at the POST, the folder of sealed records; every test of c12 unchanged
- [ ] B.3 `GET /profiles` and `GET /proof`; tests that try to get in and to learn a path
- [ ] B.4 Settings `gateway_profile_max` 20, `gateway_profile_rules_max` 100, `gateway_profile_timeout_max` 7200

## C. Backend: the gate (CON-526, CON-527, CON-528)

- [ ] C.1 The reader of commands: a table of good and bad commands, and random input that must never pass a second command
- [ ] C.2 The table of git commands and options that only read, compared with the manual of the git version in CI
- [ ] C.3 Paths, links, rules for tools, MCP names, `Agent` and `Skill`
- [ ] C.4 Setting `gateway_profile_command_chars` 4000

## D. Backend: cage, network, stop, check (CON-529, CON-530, CON-531, CON-532, CON-533)

- [ ] D.1 `Cage.cs`: the arguments of `bwrap`, the filtered bus, one thread for the life of a run
- [ ] D.2 The arguments, settings, MCP file and environment script of the engine (design 4, 5, 7)
- [ ] D.3 Stop: interrupt, wait, kill, and only then the place is free; a kill of the console
- [ ] D.4 `ProfileCheck.cs` with its traps; refused on macOS and Windows (tests on every system of `.github/systems.json`)
- [ ] D.5 Settings `gateway_profile_stop_wait` 3, `gateway_profile_check_timeout` 60

## E. Backend: run, queue, chat (CON-534, CON-535, CON-509, CON-510, CON-511, CON-513, CON-515, CON-517)

- [ ] E.1 `Chat` with a profile: the gate in `OnControl`, the second look at results, `result`, text only after the end
- [ ] E.2 `Threads.Schedule`: own places and queue; codes again before the start; the restart
- [ ] E.3 The activity log with tool names and decisions, no input
- [ ] E.4 Settings `gateway_profile_parallel` 1, `gateway_profile_queue_max` 10, `gateway_profile_queue_timeout` 14400

## F. CLI (CON-536)

- [ ] F.1 `console gateway profile list | show | add | on | off | remove | check`; `docs/CONSOLE.md`

## G. Settings page (CON-536, CON-535)

- [ ] G.1 The list and the form, both languages, both themes, 320px, with a line in the alignment test; `docs/CONSOLE-UI.md`, the gallery
- [ ] G.2 The new login before a save; setting `gateway_profile_login` 600
- [ ] G.3 The chat's badge with the profile, denied calls with their reason

## H. Docs, release, live test

- [ ] H.1 `docs/AI-GATEWAY.md`: a full example of a profile (made-up paths), the Python client with `profile`, `profiles` and `proof`, what to do on each new code, the risks of design 9
- [ ] H.2 Remove `gateway_profiles_ready` and "Status: plan only"; a security review of the whole change; merge; the release and its update test end green
- [ ] H.3 The live test of design 12 on the owner's computer, only with the owner's yes: it uses an account
- [ ] H.4 The owner's report, short and in Persian: the version, how to make the review profile, the exact JSON of a request, the new codes, what the ArcaneBot side must change
- [ ] H.5 Archive the change
