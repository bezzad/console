Each part is one pull request and leaves the gateway off. For each rule the failing test comes first. Tests use only
`tests/console/fake-claude` and `fake-codex`. Check again that the rule IDs are free before each merge.

## 1. The door (CON-500, CON-501, CON-502, CON-503, CON-517)

- [x] 1.1 Remove "Status: plan only" from the proposal in the last part; until then name the tested rules in each pull request
- [x] 1.2 Tests that try to get in: wrong, missing and old token, wrong `Host`, `Origin`, `Sec-Fetch-Site`, each forwarded header, `OPTIONS`, a console route on this port, `/api/v1/ai` on the console's port
- [x] 1.3 `HttpServer` with a limit of connections and a deadline for a request; `Gateway` opens, moves and closes the port
- [x] 1.4 The token file on Linux, macOS and Windows (tests on every system of `.github/systems.json`)

## 2. The requests (CON-504, CON-505, CON-506, CON-507, CON-514, CON-518)

- [x] 2.1 The sealed record of a request, its states and its one lock; tests kill the console in each state
- [x] 2.2 The routes of `docs/AI-GATEWAY.md`, each HTTP code and error code with a test

## 3. Text only (CON-510, CON-511, CON-512, CON-519)

- [x] 3.1 `TextOnly`: the arguments of both engines, the Codex folder and model list, the self-check
- [x] 3.2 `Chat` with `Api` set: each point of design 4 has a test with a canary (memory, CLAUDE.md, AGENTS.md, hook, skill, MCP server, `@file`, `$skill`, `/compact`, each `[[console:…]]` marker)
- [ ] 3.3 On a test machine with a real Codex ChatGPT login: a refresh of the sign-in through the linked `auth.json` keeps the owner's login, and the session is read back through the linked `sessions`. Not done: no test machine with such a login. Codex stays out of `auto`

## 4. The queue (CON-508, CON-509, CON-513)

- [x] 4.1 `Threads.Schedule` takes the requests in its one pass; tests with threads and requests on the last place
- [x] 4.2 The two times, a usage limit, a suspended account

## 5. The console (CON-515, CON-516, CON-33, CON-128)

- [x] 5.1 Settings › AI Gateway, in both languages, both themes and 320px, with a line in the alignment test
- [x] 5.2 The chat's badge, its section, and what the owner may do in it
- [x] 5.3 `console gateway`, `docs/CONSOLE.md`, `docs/CONSOLE-UI.md`; `docs/AI-GATEWAY.md` loses its "not released" note

## 6. One real request

- [x] 6.1 After the release, on the owner's computer: Network connected, the gateway on, one request through `curl` ends `completed`; the chat shows in the console, and the network report shows that the route was used.
  Done on 2.245.0 with the Python example of the guide instead of `curl`; the route was checked on the sockets
- [x] 6.2 Archive the change
