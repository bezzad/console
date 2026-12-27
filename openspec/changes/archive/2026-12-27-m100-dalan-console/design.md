# m100 design: Dalan console

## 0. The tested console wins (owner, 2026-12-02, m116)
The console itself is the owner's tested C# console, brought in as `dalan console` as it is: its own loopback
listener reached through the PC site, the gateway secret or Dalan's passkey (`auth proxy|dalan`, CON-25, CON-26), its
page with markdown, Codex and Ollama, one token per Claude (CON-27). So CON-08 to CON-12 (the console's own passkey,
code, session, recent logins), CON-15 (text only) and CON-18 (`CLAUDE_CONFIG_DIR` per account) are dropped. Where this
document says otherwise about the console itself, the tested console is right. Dalan's own parts stay (signing,
update, beta, alerts, private bots, the icon), and the rules left in this change are later steps on top of it.

## 1. Audit: what the agent and the server have today (main at `4efef0c`, 2026-12-01)

| Need of the console | Today | Gap (task) |
| --- | --- | --- |
| One native file per system | AGT-01, DEL-08: linux-x64, linux-arm64, windows-x64, macos-arm64, macos-x64; no package (ARC-06) | `windows-arm64` missing (1.6) |
| Outbound tunnel, streaming, reconnect | AGT-05 to AGT-08, AGT-12, AGT-21; SSE answers stream (SITE-22) | Visitor WebSocket is not carried; the console uses SSE + POST (section 3) |
| A site served by the agent itself | Every site forwards to `localhost:<port>` (AGT-07) | An in-process handler with no port (1.4) |
| Owner-only gate | SITE-29 to SITE-42: Dalan passkey, RP id = `Sites:Domain` | Stays as the outer gate; the console adds its own (CON-08) |
| `X-Dalan-User`, `X-Dalan-Name`, `X-Dalan-Auth-Time` | SITE-26, SITE-37: set by the proxy, visitor copies dropped | None. The console checks `X-Dalan-User` equals the owner saved at `dalan console` (CON-09) |
| `X-App-Key` | AGT-20: any header added on the PC, never sent to Dalan | None for the console (it is in-process). Kept for other bots' local apps |
| Always-on service | AGT-14: systemd and launchd restart after a crash; Windows Run key: starts at log-on, no restart after a crash | Launcher restarts on every system (1.5) |
| Launcher, versions, rollback | None: `install.sh` puts one file on the PATH | Launcher and versions folder (1.5, AGT-25) |
| Server tells "new version", minimum version | None | Tunnel message `update` and `update_required` (2.1) |
| Signed release | None; files are served as built (AGT-10) | Our signature on a release manifest (1.7) |
| Update reports, failure rate, halt, channels | None | 2.2 to 2.4 |
| Bot public or private | None: every bot can be found and started by anyone (REL-13) | REL-64 (1.1) |
| Bot linked to a site | None (TG-09 refuses `web_app` buttons) | REL-65 (1.2) |
| Owner-only icon in the chat | None | CLI-153 (1.3) |
| Security alerts from the agent | Owner hears of a new Dalan passkey (SITE-40); push (NTF-06), email (NTF-10) | Alert door for the agent, revoke link (2.5) |
| Install from `dalans.ir` | `install.sh` is on `Admin:SiteUrl` (`dalanet.ir`, AGT-10) | Also on the sites domain root (1.8) |
| Config folder | `~/.config/dalan/dalan.json` on Linux and macOS (.NET `ApplicationData`), `%APPDATA%\dalan\dalan.json` | The console folder of decision 9 is its own folder (section 4) |

## 2. Shape
- One PC = one Dalan site, named once by `dalan console` (decision 3) and saved in the agent's config. The agent serves it
  in-process: no local port, nothing listens on the PC.
- A bot of the owner MAY be linked to that site (REL-65). In the bot's chat, only the owner sees a console icon
  (CLI-153), which opens `https://<pc>.<Sites:Domain>/`. Every bot of that PC links to the same site.
- The console is allowed only for a private bot (REL-64) with a registered console passkey (decision 5). When the bot
  becomes public, the server sends `console_off` on the tunnel at once; the agent ends every console session and
  closes the shell.
- Gates in order: Dalan's passkey gate (SITE-29, mode `passkey`, forced on for the PC site), then `X-Dalan-User` must be
  the saved owner, then the console's own passkey session (CON-08 to CON-11).
- The chat with Claude Code is in the console page; the bot's chat carries only short notices (done, waiting for a
  permission) and the icon. The agent does not act as the bot (owner, 2026-12-01, Q1).

## 3. Transport
The tunnel carries no visitor WebSocket. The console page reads output by SSE (`text/event-stream`, already streamed,
SITE-22) and sends input by `POST`. Each SSE event has an id; a reconnect sends `Last-Event-ID` and the agent replays from
a small ring buffer, so a phone that sleeps does not lose output.

## 4. Data on the PC
```
<console folder>/            mode 0700 (ACL owner-only on Windows)
  README.txt                 what each file is, the schema version
  store.json.sealed          the sealed JSON (below), mode 0600
  key                        Linux only: 32 random bytes, mode 0600
  audit/2026-12.log          one sealed line per event, base64; a month per file
  claude/<account id>/       CLAUDE_CONFIG_DIR of each Claude account
```
- Sealed format: `"DLNC" | version byte | 12-byte nonce | ciphertext | 16-byte tag`, AES-GCM-256, the header as
  associated data. A new nonce on every write.
- `store.json` (inside the seal): `{"schema":1, "pc":{site, owner_id}, "passkeys":[{id, public_key, sign_count, name,
  created, last_used}], "sessions":[{id_hash, passkey, created, last_seen, device}], "recent_logins":[...],
  "accounts":[{id, name, kind}], "settings":{...}, "revoke_tokens":[hash]}`. Tokens are kept only as SHA-256 hashes.
- Migrations: `schema` goes up by one; each step is one small pure function `vN -> vN+1`, run on load, then saved.
- Writes: `store.json.sealed.tmp` with mode 0600, flush to disk, then replace (`File.Move` with overwrite; on Windows
  `MoveFileEx` with write-through). A `*.tmp` left by a power cut is deleted at start.
- Key: Windows DPAPI (`CryptProtectData`, user scope, by P/Invoke: the `ProtectedData` class is a NuGet package),
  macOS Keychain (`SecItemAdd` / `SecItemCopyMatching` by P/Invoke on Security.framework), Linux the `key` file.
- `dalan console uninstall` deletes the folder, the Keychain item and the PC site's link; nothing is left.
- Claude Code keeps its own login in its config folder (`.credentials.json` on Linux and Windows, the Keychain on
  macOS). It is Claude's file, outside our sealed store, owner-only and deleted by `uninstall` (Q4).

## 5. Passkey of the console
- RP id = the PC site's host (`<pc>.<Sites:Domain>`), different from Dalan's (`Sites:Domain`), so the two never mix.
- First registration: `dalan console passkey add` prints a one-time code (random, kept as a hash, 10 minutes, one use);
  the page asks for it before `navigator.credentials.create`. Later passkeys need a passkey session plus a new code.
- Verify: ES256 (ECDSA P-256) and RS256 with .NET's own classes; a small CBOR reader for the attested key; attestation
  `none` only; user verification required; origin exactly the site; sign count checked.
- Session cookie `__Host-dalan_console`: HttpOnly, Secure, SameSite=Strict, Path=/, random id kept as a hash, idle and
  absolute limits (section 9).

## 6. Update
- Layout: `<bin>/dalan` is the launcher; versions live in `<data>/dalan/versions/<version>/dalan`, and `current` names one.
  The launcher is the same file run as `dalan` (no subcommand needed by the service): it starts `current` and watches it.
- The server answers the session open with `update: {version, min_version}` when a newer version is out for the agent's
  channel (m109: every release restarts the server, so every agent opens a new session and hears of it; no push needed). The agent downloads `/downloads/<file>` and `manifest.json` + `manifest.sig` in the background.
- Signature: ECDSA P-256 over `manifest.json` (version, file names, SHA-256 of each). The public key is in the agent; the
  private key is a CI secret and never on the server. No Authenticode or Apple signing (decision 6).
- Install when idle: no open console session, no shell, no request for `Sites:AgentUpdateIdleSeconds`. Switch `current`, the
  launcher restarts; the new version must open its tunnel within `Sites:AgentUpdateHealthSeconds`, else the launcher puts
  `current` back and reports `rollback`.
- Blocked: the file vanished or cannot be run (an antivirus): report `blocked`, keep the old one, print a warning in
  `dalan status`, and send the owner a notice (push, else email).
- Minimum version: the server answers an older agent's session with 426 `update_required`; the agent updates at once.
- `dalan update` does the same by hand and prints each step.

## 7. Reports and rollout
- The agent posts `{agent_version, from_version, os, arch, channel, result}` after each try. No user, no PC name, no
  path. The server's access log still records the address (legal duty, rule 13), apart from the statistics.
- Admin: per version and channel, tries and the failure rate (failure + rollback + blocked). When it passes
  `Sites:AgentHaltFailurePercent` after `Sites:AgentHaltMinReports` reports, the rollout of that version stops by itself.
- Channels (owner, 2026-12-02, m114): a user turns on beta versions in their own account; a release goes only to them
  until an admin presses Make public (no success gate; the failure rate is on the same row).

## 8. Shell, chat and alerts
- Shell: off by default; only `dalan console shell on|off` on the PC changes it. ConPTY (`CreatePseudoConsole`) on
  Windows, `forkpty` on Linux and macOS, both by P/Invoke. The console refuses to start as root (Linux, macOS) or
  elevated (Windows). The shell closes after `shell_idle_minutes`.
- Chat: Claude Code runs headless (`claude -p --output-format stream-json`) in the folder the owner picks. The page shows
  every byte as text (`textContent`), never HTML. CSP: `default-src 'self'; script-src 'self'; style-src 'self';
  connect-src 'self'; img-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'`.
- Alerts (decision 15): the agent calls a server door with its key; the server sends push, else email, with a link to
  `https://<pc>.<Sites:Domain>/.console/revoke#<token>` that ends every console session. Dalan's own alerts (password,
  Dalan passkey, new device) use the same notice with a Dalan revoke link.

## 9. Settings
Server (admin panel, rule 4), start values:
- `Sites:AgentUpdateIdleSeconds` 120, `Sites:AgentUpdateHealthSeconds` 60, `Sites:AgentMinVersion` empty (none); m109 and m110 put them in the Sites section, which owns the tunnel.
- `Sites:AgentHaltFailurePercent` 5, `Sites:AgentHaltMinReports` 20 (m113).
- `Agent:BetaUsers` (user ids, start empty).
- `Sites:ConsoleCodeMinutes` 10 (first passkey code life).
On the PC (`dalan console set <name> <value>`): `session_idle_minutes` 30, `session_max_hours` 12,
`shell_idle_minutes` 15, `sse_replay_kb` 256.

## 10. Questions for the owner
- Q1 (answered 2026-12-01): the Claude chat is in the console page, not in Dalan's chat with the bot.
- Q2 (answered 2026-12-01): serve the install scripts on both `dalanet.ir` (AGT-10, stays) and `dalans.ir` (AGT-29).
- Q3 (2026-12-02): updates come from Dalan's own server (`/downloads`), never a foreign host.
- Q4 (2026-12-02, owner said "continue" with the default): accept Claude Code's own login file in `CLAUDE_CONFIG_DIR`;
  it is Claude's file, not ours. The folder stays 0700 and `uninstall` deletes it. Our own tokens stay sealed.
- Q5 (2026-12-02, default): "a new PC" is the first `dalan console` on a machine for that Dalan account.
- Open (decision 16 and the end of the list): a second passkey to unlock the shell; Codex, Ollama and account switching in the public version.

## 11. Quality (decisions 12 and 13)
Each milestone: failing tests first (rule 9), then code; `/code-review` and `/simplify` on the diff before push; CI
once per PR. Every P/Invoke has a test on its system in the release run (DEL-10). A release reaches beta first.
