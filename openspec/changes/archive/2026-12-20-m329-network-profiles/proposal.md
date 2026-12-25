# Proposal

## Why
The owner asked three things about Settings › Network (m327): an SSH server should not ask for a password when this PC already has a key for it; a wrong password or an unreachable server should fail with a clear reason before anything changes; and the console should keep several connections and let the owner pick the active one.

## What Changes
- Network keeps a list of connections (name, type, state) with New, Edit, Delete and Use; one is active or none (Off). The limit is the `network_profiles` setting (default 10).
- SSH setup first tries the keys this PC already has (ssh-agent, `~/.ssh`, `~/.ssh/config`) with no prompt, and asks for the password only when no key is accepted.
- The trial login checks the server before any change and gives one clear reason: wrong password, key not accepted, server unreachable, host key changed, or what the server lacks.
- Dalan's own hosts (`network_direct`, default `dalanet.ir,dalans.ir`) never go through a tunnel.

## Capabilities

### New Capabilities

### Modified Capabilities
- `console` adds network profiles, key-first SSH and a checked trial login.

## Impact
The embedded agent (ConsoleNetwork, NetworkSsh), Settings › Network, the console gallery, the user guide and tests change. The saved single connection of m327 moves into the list by itself.
