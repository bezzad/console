# Safety gaps left from the first plan

Status: plan only

## Why

m100, the first plan of the console, is archived (2026-12-27). Checked against the code of that day, some security and data
rules of it are still not built. They matter for the console as a program of its own.

| Gap | Today |
| --- | --- |
| Windows "Run as administrator" | Only user id 0 is refused (`Api.Serve`, `Term.Open`): an elevated Windows console gives an elevated terminal |
| Never root | No test |
| Security review | Never done as one pass; no list of which attack has a test |
| `*.tmp` left by a power cut | `Paths.WriteAtomic` removes its own file only when the program lives to do it; nothing removes it at start |
| A store of a newer version | Refused (`Store.Migrate`), no test |
| Uninstall | No command: the owner deletes the folders by hand |

## What Changes

- The console refuses to run elevated on Windows, as it refuses root (CON-20).
- A security review, with a test for each attack (CON-24). It is a task here and is not done yet.
- Temporary files of a stopped write are removed at start; a newer store is refused and tested (CON-05).
- `console uninstall` removes what the console made (CON-06).

CON-05, CON-06 and CON-20 are built, each with its tests. CON-24 is not: the pull request that builds it removes the line
"Status: plan only".

## Capabilities

### New Capabilities

### Modified Capabilities

- `console`: CON-05, CON-06, CON-20, CON-24 (new in the main spec; the IDs are those of m100).

## Open questions (the owner decides)

- Beta of about 10 people before a version goes to everyone (m100 6.3, decision 13). Today each release goes to everyone,
  and the console has no channel.
- macOS Keychain for the key (m100 3.2). CON-04 keeps the key in a 0600 file. The files have no code signature, so the
  Keychain would ask again after each update. Suggested: keep the file.
