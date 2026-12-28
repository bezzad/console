# Profiles: AI Gateway requests with tools

Status: plan only

Paused. c19-gateway-projects comes first.

c20-gateway-no-token removed the gateway's token, so CON-537 (a proof made with that token) is dropped here. The parts of
`design.md` about the token no longer hold: look at the threats of its section 9 again before this work goes on.

## Why

A program can ask the console for text (c12), but not for work that needs tools, such as a code review in a project folder.
Today such a program starts Claude Code itself, with its own sign-in, network and rules. This work should go through the console too.

## What Changes

- The owner makes **profiles**: a folder, the allowed and denied tools, a few MCP servers, a longest run time, and which programs may
  use it. None exists after an install, and no call of the API makes or changes one.
- `POST /api/v1/ai/requests` takes one new optional field, `profile`: only a name. A request without it stays as it is: text only.
- The console decides on **every tool call** itself. What a profile does not allow is denied at once, nobody is asked, and the run
  goes on. On top of that, the whole run is in a cage of the operating system that hides the console's folder.
- Where this cannot be enforced, the request is refused with `rules_not_enforceable`: at first macOS, Windows and Codex.
- The AI uses the console's Network connection; the commands it starts do not.
- Stop, cancel and a timeout end every process of the run, also one that detached itself.
- Profile runs have their own places and queue, so a long review does not hold up a short text request.
- Two new reads: the profiles a `source` may use, and a proof that the port belongs to the console.

## Capabilities

### New Capabilities

### Modified Capabilities

- `console`: new rules CON-522 to CON-537; CON-509, CON-510, CON-511, CON-513, CON-515 and CON-517 change for profiles.

## Impact

- The API stays v1 (design 2). The contract with `dalan` does not change. No package is added to the program.
- Linux needs `bubblewrap`, and `xdg-dbus-proxy` for a profile that uses the keyring. Without them a profile is "not ready".
- New files `Profiles.cs`, `ToolGate.cs`, `Cage.cs`, `ProfileCheck.cs`; changes in `Gateway*.cs`, `Chat.cs`, `Chat.Api.cs`,
  `Threads.Schedule.cs`, `Store.cs`, `Program.cs`, `Api.cs` and the page.
- The store keeps its version and gets two optional sections (design 10). 10 new settings (design 11).

Nothing is built by this text. The pull request that builds the last part removes the line "Status: plan only".

## Decisions of the owner

On 2026-12-27 the owner said yes to the design and to all four:

| # | Question | Decision |
|---|---|---|
| 1 | Profiles only on Linux at first; macOS and Windows refuse them | Yes |
| 2 | Hooks never run in a profile, not even the owner's own | Yes: with hooks on, an installed mod can approve a call past the console (design 5) |
| 3 | The project's own settings and skills never load; its CLAUDE.md can, as plain text | Yes: a project's settings can start programs |
| 4 | A run gets only the keyring part of the session bus, and only when its profile says so | Yes: with the whole bus a command can leave the cage |
