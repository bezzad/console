# Design

## Context
Dalan embeds its console in one Native AOT file. The existing Store seals one document. Account helpers already separate online processes from local models and shells.

## Goals / Non-Goals
Scope outbound routing to the two engines and quota checks. Keep the OS network, VPN, terminal and Dalan relay unchanged. No TUN, external UI code or custom tunnel protocol.

## Decisions
- Keep private network data outside public config in Store. Give only online engine launches loopback proxy variables and use an explicit proxy for quota HTTP. Off keeps the original environment. The system option uses the machine's configured proxy.
- Rebuild one allowed outbound and a mixed loopback listener. Feed sing-box over stdin. Use a bounded official release download and verify the GitHub asset digest, platform and version before replacement. Install and update require separate explicit clicks.
- Use system OpenSSH. Confirm the host fingerprint, use a one-shot in-memory password helper, inspect the OS, then wait for a second confirmation on the same session. Install a dedicated systemd service and restricted console key. Use that key on subsequent SSH checks. Never expose child diagnostics or secrets.
- Show a named status in Settings and an accessible header indicator. A single server worker checks the route even with no open tab. Reset is serialized with edits.
- Defaults in console configuration: network_probe (https://www.gstatic.com/generate_204), network_interval (10 seconds), network_timeout (5 seconds), network_failures (3), network_backoff (300 seconds maximum), network_download_mb (128), network_install_timeout (120 seconds), network_confirm (120 seconds), network_reality_host (www.microsoft.com), network_reality_port (443). The upstream release origin is a fixed trust boundary.

## Risks / Trade-offs
The browser needs camera access and QR support. Use paste as fallback. System proxy discovery depends on the service environment. A running process keeps its environment until relaunched. A server needs an available port and root or passwordless sudo. Never change a firewall or replace an unrelated service.
