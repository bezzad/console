## MODIFIED Requirements

### Requirement: CON-369 A ping per connection
**Ping** SHALL test every connection, and a row's button that one: a TCP connection straight to the server's host and
port (the system proxy's for System proxy), never through the route, in the background with no network lock, at most
`network_ping_parallel` at a time, each within `network_ping_timeout` seconds. The row SHALL show "120 ms" with a
colour and a word (good, fair, slow by `network_ping_good` and `network_ping_slow`) or a short reason. When a connection to a reserved address that nobody has
(192.0.2.1) is accepted, a system VPN answers in the servers' place: the row SHALL say so and show no ms.

#### Scenario: Nothing private
- **WHEN** a ping ends
- **THEN** its answer and its `network.log` line hold the kind, a masked host, the port and the result, never a link, UUID, key or password

#### Scenario: Ping all
- **WHEN** the owner presses Ping
- **THEN** the request answers at once, each row shows "testing", then its time or its reason

#### Scenario: A server that does not answer
- **WHEN** a server does not answer within `network_ping_timeout`
- **THEN** its row says "No answer" and the other rows keep their own results

#### Scenario: A system VPN answers
- **GIVEN** a system VPN that accepts every connection by itself
- **WHEN** the owner presses Ping
- **THEN** the row says that the system VPN answered, with no ms and no good or slow

### Requirement: CON-371 Connected means traffic passes
A network check SHALL pass only when, through the route and within `network_timeout`, `network_probe` answers 2xx. The
status SHALL be Connecting before the first result, "sing-box is up but no traffic passes" with the host and reason after
a failed check, and after a passed one Connected with the probe's ms, only if Claude and Codex answer too (CON-437).
Only probe hosts and a short reason SHALL be shown or logged.

#### Scenario: sing-box runs, the tunnel is dead
- **GIVEN** sing-box listens but closes every connection
- **WHEN** the checks run
- **THEN** the status is never Connected; it says no traffic passes, with the host and the reason

#### Scenario: A route that reaches only the light address
- **WHEN** www.gstatic.com answers through the route but api.anthropic.com does not
- **THEN** the status is not Connected and its reason names api.anthropic.com

### Requirement: CON-372 Claude and Codex take the route, Dalan never does
While a connection is on, every Claude Code and Codex process of the console SHALL get the proxy variables with one
loopback address and `NO_PROXY` with the `network_direct` hosts. It SHALL be an `http://` address, also when the system
proxy is a SOCKS one (Claude Code has no SOCKS support). sing-box SHALL send the `network_direct` hosts direct. The
address SHALL keep its port as long as the console runs. After Stop new processes SHALL get no proxy variables, and the
address SHALL lead straight out for those that still have it. While a connection is on but down it SHALL stay closed.

#### Scenario: Use another connection
- **WHEN** a Claude terminal runs and the owner presses Use on another connection
- **THEN** its proxy address still answers and leads to the new route

#### Scenario: Stop
- **WHEN** the owner stops the network
- **THEN** the next Claude and Codex turns have no proxy variables

#### Scenario: A turn that runs while the owner presses Stop
- **GIVEN** a Claude in the middle of a turn that started on the connection
- **WHEN** the owner presses Stop
- **THEN** its next request through the same address goes out direct, and after another Use through the new connection

### Requirement: CON-373 A dead tunnel stops with its reason
When `network_dead` retries in a row end with no passed check, the console SHALL stop the route, closed, with no more
tries; the page SHALL show a red "Stopped" with the number of tries and the last reason, and `network.log` SHALL hold
the same line without a link, UUID, key or password. Reset or Use SHALL start it again from zero. No network lock SHALL
be held while sing-box stops, and the page SHALL stay free.

#### Scenario: The server never carries traffic
- **GIVEN** `network_dead` is 5
- **WHEN** every check fails
- **THEN** after the fifth retry the status is Stopped with "no traffic passed after 5 tries" and the reason

#### Scenario: Traffic passes, but no AI
- **WHEN** `network_probe` answers through the tunnel and the AI addresses do not
- **THEN** the route is not restarted or stopped; it stays up and is checked every `network_interval`

### Requirement: CON-427 One network status badge
Settings › Network SHALL show the state (Off, Connecting, Connected, Only Claude or Codex works, Neither works, No traffic, Retrying, Stopped, Offline or no answer) in exactly one badge beside the page's title, and nowhere else on the page. The active connection's row SHALL hold the reason of a problem, Reset and Stop. The other settings pages SHALL not show the badge.

#### Scenario: Off
- **WHEN** no connection is in use
- **THEN** the badge says Off once, no row has a reason or Reset, and there is no Connection status section

#### Scenario: A stopped route
- **WHEN** the route stopped
- **THEN** the badge is a red "Stopped", and the active connection's row says why and offers Reset

#### Scenario: Narrow phone
- **WHEN** the badge does not fit beside the title at 320 px
- **THEN** it stands under the title on the title's own edge and nothing scrolls sideways

## ADDED Requirements

### Requirement: CON-437 Connected means Claude and Codex answer
The status SHALL be Connected (green) only when each address of `network_probe_ai` answers through the tunnel and does not
refuse it: a status 403 or 451 is refused, any other status is reached. An address MAY carry its program's name
(`claude=https://…`, `codex=https://…`); one without a name counts for both. The check SHALL send no token.

#### Scenario: Google answers, Claude and Codex refuse
- **WHEN** `network_probe` answers 204 and both AI addresses answer 403 through the tunnel
- **THEN** the status is not Connected; it says that Claude and Codex do not work

#### Scenario: Both answer
- **WHEN** both answer 405 or 401
- **THEN** the status is Connected with the probe's ms

### Requirement: CON-438 A system VPN in the way is named
When the route has a problem and a system VPN answers for every address (CON-369), the row in use SHALL say in one
sentence that the connection runs inside the system VPN and that turning the VPN off is worth a try. The console SHALL
never change or go around the system VPN.

#### Scenario: A problem with the VPN on
- **WHEN** Claude does not answer through the tunnel and the system VPN is on
- **THEN** the reason is followed by the sentence about the VPN

#### Scenario: Connected with the VPN on
- **WHEN** Claude and Codex answer
- **THEN** nothing is said about the VPN

### Requirement: CON-440 Claude and Codex each have their reason
When only one program works the badge SHALL name it, and when none works it SHALL say so. The row in use SHALL say in one
short sentence per program why it does not work, with the host: the server's country is refused, the server's address is
refused, or no answer. The log SHALL hold each program's result with the host, the status and the reason, never the
remote text.

#### Scenario: Only one works
- **WHEN** api.anthropic.com answers 405 and chatgpt.com answers 403 with `unsupported_country_region_territory`
- **THEN** the badge says that only Claude works, and the row says that chatgpt.com does not accept the server's country

### Requirement: CON-439 The log says Stop
The network log SHALL call the owner's Stop "stop" and a move to a connection "use".

#### Scenario: Stop
- **WHEN** the owner presses Stop
- **THEN** the log has "action stop" and "route moved to off"
