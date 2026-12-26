# Local AI Gateway

Status: plan only

## Why

Other programs on the owner's computer (first ArcaneBot, in Python) need an AI answer. Today each one needs its own sign-in, its
own choice of account and model, its own usage limits and its own VPN. The console has all of these.

## What Changes

- A local HTTP API on `127.0.0.1` and a port of its own, off by default, with a bearer token. A program posts a prompt, gets a
  `request_id` at once, and reads the answer later. The exact contract is `docs/AI-GATEWAY.md`.
- Each request is a new chat of the console, on the same runner, accounts, queue and Network as every other chat.
- Such a chat is text only: the engine gets no tool that can run, read, change or fetch something, and nothing of the owner's
  (memory, instructions, hooks, skills, plugins, MCP servers). An engine that cannot show this is refused.
- The chat shows in the console under the name of the program that asked.
- Settings: on and off, the port, a new token. A `console gateway` command does the same.

## Capabilities

### Modified Capabilities

- `console`: new rules CON-500 to CON-519; CON-33 and CON-128 change for the chats of the API.

## Impact

- New files `Gateway.cs`, `GatewayApi.cs`, `TextOnly.cs`; small changes in `Chat.cs`, `Threads.Schedule.cs`, `Sources.cs`,
  `Sessions.cs`, `Config.cs`, `Store.cs`, `Http.cs`, `Api.cs`, `Update.cs`, `Audit.cs`, `Term.cs`, `Program.cs` and the page.
- The store keeps its version. It gets one optional section, `session_api`. The requests are files of their own (design 6).
- The contract with `dalan` does not change. No package is added.
- 17 new settings, all in the design (section 9).
- This pull request has only the plan and the contract. The change that builds it removes the line "Status: plan only".
