## ADDED Requirements

### Requirement: CON-371 Connected means traffic passes
A network check SHALL pass only when, through the route and within `network_timeout`, `network_probe` answers 2xx and
each address of `network_probe_ai` answers with any HTTP status. The status SHALL be Connecting before the first
result, "sing-box is up but no traffic passes" with the host and reason after a failed check, and Connected with the
probe's ms after a passed one. Only probe hosts and a short reason SHALL be shown or logged.

#### Scenario: sing-box runs, the tunnel is dead
- **GIVEN** sing-box listens but closes every connection
- **WHEN** the checks run
- **THEN** the status is never Connected; it says no traffic passes, with the host and the reason

#### Scenario: A route that reaches only the light address
- **WHEN** www.gstatic.com answers through the route but api.anthropic.com does not
- **THEN** the status is not Connected and its reason names api.anthropic.com

### Requirement: CON-372 Claude and Codex take the route, Dalan never does
While a connection is on, every Claude Code and Codex process of the console SHALL get the proxy variables with one
loopback address and `NO_PROXY` with the `network_direct` hosts. The address SHALL keep its port while the network is
on. sing-box SHALL send the `network_direct` hosts direct. After Stop new processes SHALL get no proxy variables.

#### Scenario: Use another connection
- **WHEN** a Claude terminal runs and the owner presses Use on another connection
- **THEN** its proxy address still answers and leads to the new route

#### Scenario: Stop
- **WHEN** the owner stops the network
- **THEN** the next Claude and Codex turns have no proxy variables

### Requirement: CON-373 A dead tunnel stops with its reason
When `network_dead` retries in a row end with no passed check, the console SHALL stop the route, closed, with no more
tries; the page SHALL show a red "Stopped" with the number of tries and the last reason, and `network.log` SHALL hold
the same line without a link, UUID, key or password. Reset or Use SHALL start it again from zero. No network lock SHALL
be held while sing-box stops, and the page SHALL stay free.

#### Scenario: The server never carries traffic
- **GIVEN** `network_dead` is 5
- **WHEN** every check fails
- **THEN** after the fifth retry the status is Stopped with "no traffic passed after 5 tries" and the reason
