# m100: Dalan console (plan): Claude Code on the user's PC, from the phone

## Why
The owner (2026-12-01) wants to run Claude Code on his own PC from his phone, through Dalan, with no public IP and no
foreign host. He gave 16 design decisions. This change records them as rules and ordered tasks before any code, so the
work can be built in small milestones and resumed from another account by reading this folder.

This change is a plan: docs and spec only. Each stage of `tasks.md` becomes its own milestone and PR.

## The 16 decisions (owner, 2026-12-01)
1. Prerequisites first: what the agent and the server need is the first group of tasks (`tasks.md` stage 1 and 2).
2. The console is inside the native C# agent `dalan`: one code, one file per system and CPU (Windows, macOS, Linux; x64
   and arm64). Terminal with ConPTY on Windows and `forkpty` elsewhere. Smallest set of packages; each one must be proven
   clean under Native AOT and trimming. Goal for the console: zero packages.
3. One subdomain per PC. `dalan console` makes it and keeps its name locally. Other bots of the same PC use the same
   subdomain; no new subdomain is made for them.
4. Passkey inside the console: the console registers and checks it itself and keeps only the public key on the PC. The
   first registration uses a one-time code the CLI prints. Dalan's owner-only passkey (SITE-29) stays as well.
5. A public or private setting for each bot. A public bot never has a console. A private bot has a console only when a
   passkey is registered. When a bot becomes public, the connection is cut at once.
6. The first install is only from `dalans.ir` with `curl`, with no need for the international internet. Updates only when
   there is internet. No code-signing certificate.
7. Automatic update: the server says a new version is out on the agent's open connection. The agent downloads in the
   background, checks our own signature silently, and installs when idle. If the new version does not come up, the
   launcher goes back to the old one. `dalan update` updates by hand. If an antivirus blocks the update, the user is
   warned. The server enforces a minimum version.
8. Update statistics: the agent reports version, system and the result (success, failure, rollback, blocked). The
   dashboard shows the failure rate of each version; above an admin limit the rollout stops. No personal data is sent.
9. Data in one encrypted JSON file, with no package, only on the user's PC, apart from bots and with no sync to the
   server, in each system's standard folder: Linux `~/.config/dalan/console`, macOS
   `~/Library/Application Support/dalan/console`, Windows `%APPDATA%\dalan\console`.
10. The whole file is sealed with .NET's own AES-GCM. The key is never in the executable: a random key per PC, kept by
    the system (DPAPI on Windows, Keychain on macOS through P/Invoke, a key file with mode 0600 on Linux). The data file
    is owner-only too. Writes are atomic (temporary file, then replace). Each Claude account has its own
    `CLAUDE_CONFIG_DIR` inside the console folder.
11. A clean data layout from day one: everything in that one folder, documented, versioned, with simple migrations. No
    token or JWT outside the sealed file, no temporary file left behind; removing the console deletes everything. The
    audit log is in the same folder.
12. Code quality: light, clean, no bugs. Every change is reviewed and refactored before push; fix releases near zero.
13. Release channels: `beta` for about 10 close people, who get each version first, and `stable` for everyone. A version
    goes to stable only after full testing in beta with zero failures.
14. A security review task: path traversal, XSS in the chat output (output is always plain text), auth bypass, strict CSP.
15. Security alerts for a passkey or password change and a login from a new device or PC: push, else email, with a link
    that ends the session. Normal logins get no alert; a "recent logins" list instead.
16. The shell is off by default and turned on only from the CLI on the PC. It runs as the normal user, never root, and
    closes after idle time.

## What changes
- New capability `console` (rules CON-01 to CON-24) and new rules REL-64, REL-65, CLI-153, AGT-24 to AGT-30, SITE-43, ADM-30 to ADM-32, DEL-11, DEL-12 and NTF-15 in
  their capabilities for the prerequisites. No current rule is changed. See `specs/`.
- Rule IDs are written after the title, like `### Requirement: One file per system (CON-01)`, so `check-rules.sh`
  (DEL-02) does not ask for tests of rules no milestone has started. A milestone moves an ID to the front
  (`### Requirement: CON-01 One file per system`) in the same PR as its failing test.
- New settings are listed in `design.md` section 9.

## Open questions (owner decides later)
- A second passkey to unlock the shell?
- Do Codex, Ollama and switching between Claude accounts stay in the public version?
- More questions where a decision meets the current code: `design.md` section 10.
