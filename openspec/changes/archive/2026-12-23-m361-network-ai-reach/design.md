# Design

## Context: what was proven and what was not
| Question | Answer | Evidence |
|---|---|---|
| Is only gstatic checked? | No. Green already needed an answer of api.anthropic.com and chatgpt.com, but any status passed | `NetworkCheck.cs:45` in 2.208.0, unchanged since |
| Can a refused exit address be green? | Yes, a 403 is "answered" | A failing test first |
| Did the owner's servers send a 403? | Not known: 2.208.0 did not log it. This version does | - |
| Does the tunnel work inside a system VPN? | Yes: with the VPN on, all three hosts answered through it | The owner's log at 01:29:27 |
| Is the 14 ms ping real? | No: 192.0.2.55, 198.51.100.7 and 203.0.113.9 (reserved, nobody has them) also accept a connection in 14 to 15 ms on that computer | A read-only look on 2026-12-23 |
| Did Use turn the route off? | No. Only the Stop button sends `use` with an empty id; the log called it "use" | `network.js` `networkRow`, `ConsoleNetwork.Change` |
| Do the variables reach the real Claude Code and Codex? | A test starts the real programs with exactly these variables | CI |

## Decisions
- **Ask the API paths, with GET and no token.** `https://api.anthropic.com/v1/messages` and
  `https://chatgpt.com/backend-api/codex/responses` answer 405 to a caller that is let in. The home pages may show a browser
  check that says nothing about the programs. 403 and 451 mean refused; every other status means reached.
- **Region or access.** Up to 4 KB of a refusal is read for known words (`unsupported_country`, `region`). Only our own word
  for it leaves the check, never the remote text.
- **The tunnel and the AI are two answers.** `network_probe` decides whether the tunnel lives (retry, dead stop). The AI
  answers only decide the colour: a restart of the program cannot change a country.
- **A VPN that answers for everybody is found by asking for nobody.** One connection to 192.0.2.1 (RFC 5737). If it is
  accepted, something on this computer answers in the server's place. No interface names, the same on every OS.
- **We stay inside the system VPN.** It works, and going around it could break a company VPN's rules.
- **After Stop the address goes straight out.** The environment of a running process cannot be changed, and Stop means direct.
  While a connection is in use but down, it stays closed as before.

## Risks / Trade-offs
- A new status that means "refused" would be green until it is added.
- The test with the real programs follows their latest release, like the one with the real Xray.
