# Design

## Context
m327 keeps one connection in the sealed Store (`network.mode`, `network.v2ray`, `network.ssh`). The SSH flow is scan, password login and inspection on one pinned OpenSSH session, then provisioning after a second confirmation.

## Decisions
- Store: `network.profiles` (id, name, type `v2ray` | `ssh` | `system`, and the same private data as m327) and `network.active` (an id or empty for Off). On start an m327 document moves into one profile, active when its mode was. The browser gets only id, name, type, the active id, the limit and the route state.
- A new profile becomes active once it passed its check (sing-box `check` for V2Ray, the proxy lookup for System, the console key's status check for SSH). The tunnel of the old profile runs until then. Edit changes the name, and for V2Ray the link (blank keeps it). Delete asks first; deleting the active profile turns the route off. The SSH server keeps its service.
- SSH address: `ssh -G` resolves a `~/.ssh/config` alias to its host and port. The host key is still pinned by `ssh-keyscan` and checked on every login (`StrictHostKeyChecking=yes`, `HostKeyAlias`).
- Login first runs `ssh` with the owner's own config and agent, `BatchMode=yes` and publickey only: no prompt. When the agent socket is not in the service environment, the usual user sockets are tried (`$XDG_RUNTIME_DIR/gcr/ssh`, `keyring/ssh`, `ssh-agent.socket`). Only when no key is accepted the page asks for the password (m327's one-shot askpass pipe).
- The inspection script prints `ok <os> <cpu>` or `fail <reason>` (os, systemd, python, sudo, exists) before reading anything; sudo is checked there, not in the middle of the install. OpenSSH's own error text is read in memory only, mapped to one of `password`, `key`, `unreachable`, `hostkey`, and dropped. A rejected password or key keeps the pending server open until it expires, so the owner may try again.
- `NO_PROXY` of the engines gets `network_direct` (each host and its subdomains), next to localhost.
- New settings: `network_profiles` (10, 1 to 100), `network_direct` (`dalanet.ir,dalans.ir`).

## Risks / Trade-offs
A service started by systemd may not see the desktop's ssh-agent; the fallback sockets cover GNOME and a user `ssh-agent.socket`, others need a key file without a passphrase or the password. A `ProxyJump` in `~/.ssh/config` is used for the login, but the host key is scanned directly, so such a server may fail as unreachable.
