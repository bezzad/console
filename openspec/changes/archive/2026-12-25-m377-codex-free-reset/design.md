## Context

Codex documents the free resets in its app-server protocol (learn.chatgpt.com/docs/app-server, "Rate limits" and "Earned rate-limit resets", read on 2026-12-25; the schema of the installed codex-cli 0.179.0 says the same): `account/rateLimits/read` answers `rateLimitResetCredits {availableCount, credits: [{id, resetType, status, expiresAt, …}] | null}` and `account/rateLimitResetCredit/consume {idempotencyKey, creditId?}` answers `outcome`: `reset`, `alreadyRedeemed`, `nothingToReset` or `noCredit`. No real reset was read or used while this was built.

## Decisions

- The quota read stays the light one (`excludeResetCreditDetails`). Only when its answer has a count above 0 does the same talk ask once more with the details. If that fails, the count and the usage stay.
- `availableCount` is authoritative and the list may be shorter, so with several resets the card says "one until …", which is always true.
- Numbers that are stale, or an expiry that has passed, carry no resets: unknown is not shown.
- Whether this Codex can use a reset is read from its own schema (`codex app-server generate-json-schema`, offline, about 40 ms), kept until its program file changes. The method itself is never called to find out.
- The page makes one id per confirmed press and keeps it until the console says how it ended. It is the `idempotencyKey`. The console also keeps the id of an attempt with an unknown end per account on disk and uses it again for the next press, also from another device or after a restart. `creditId` is left out: Codex takes the next available one, so a retry is the same request.
- Only the page's request can use a reset: the signed cookie, the csrf token, `confirm: true`, and behind Dalan also the agent's proof (CON-85), which another program of this computer cannot have. Nothing else calls it.
- The notice has its own small request, so the quota itself is still read only while the page shows it (CON-301). It stays until the owner closes it; the closed ones are kept on the PC, so another device does not show them again.
- Claude: only a link. Its offer was never seen and its fields are not known.

## Risks / Trade-offs

- The details come from a second lookup of Codex; when it hangs, the first numbers of that read come after `codex_usage_timeout`.
- Codex can change the protocol. Unknown fields and outcomes are treated as unknown, never as a success.
