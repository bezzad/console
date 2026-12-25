## ADDED Requirements

### Requirement: CON-368 Each connection shows its kind
Settings › Network SHALL show, beside each connection's name, an icon and a small label of its kind: VLESS, VMess,
Trojan, Shadowsocks, JSON (an imported JSON config), SSH or System proxy. The console SHALL send only the kind, never
the server, the link or a key. An icon SHALL be drawn in the page (rule 7) and the label SHALL say the kind in words.

#### Scenario: A freely named connection
- **WHEN** the owner names a VLESS link "Office"
- **THEN** its row shows the VLESS icon and the label "VLESS" beside "Office"

### Requirement: CON-369 A ping per connection
**Ping** SHALL test every connection, and a row's button that one: a TCP connection straight to the server's host and
port (the system proxy's for System proxy), never through the route, in the background with no network lock, at most
`network_ping_parallel` at a time, each within `network_ping_timeout` seconds. The row SHALL show "120 ms" with a
colour and a word (good, fair, slow by `network_ping_good` and `network_ping_slow`) or a short reason.

#### Scenario: Nothing private
- **WHEN** a ping ends
- **THEN** its answer and its `network.log` line hold the kind, a masked host, the port and the result, never a link, UUID, key or password

#### Scenario: Ping all
- **WHEN** the owner presses Ping
- **THEN** the request answers at once, each row shows "testing", then its time or its reason

#### Scenario: A server that does not answer
- **WHEN** a server does not answer within `network_ping_timeout`
- **THEN** its row says "No answer" and the other rows keep their own results

### Requirement: CON-370 A clean switch between connections
One worker SHALL start and stop sing-box. Use on another connection SHALL stop the running sing-box, wait until it has
ended, and only then start the new one; two sing-box routes SHALL never run at once and a retry of the old route SHALL
never start after the switch. No network lock SHALL be held while sing-box stops or starts. A failed new start SHALL
show its state and reason (Retrying, then Stopped per CON-366), and the page SHALL stay free.

#### Scenario: Use while another runs
- **GIVEN** connection A is in use
- **WHEN** the owner presses Use on B
- **THEN** the log shows A's sing-box stopped before B's starts, and at no time do two run

#### Scenario: The new start fails
- **WHEN** B's sing-box ends at once
- **THEN** A stays stopped, B is Retrying and then Stopped with its reason, and every request still answers at once
