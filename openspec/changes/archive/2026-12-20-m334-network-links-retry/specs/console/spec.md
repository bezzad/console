## ADDED Requirements

### Requirement: CON-358 V2Ray links in their common forms
The link reader SHALL accept VLESS, VMess, Trojan and Shadowsocks links with Reality or TLS and the tcp, ws, grpc,
http, httpupgrade, quic or xhttp transport. It SHALL ignore parameters it does not use, allow an empty host or flow,
a punycode domain and any port from 1 to 65535. A transport that the installed sing-box cannot run SHALL get an error
that names it (XHTTP, or "this transport"), never only "not valid". The link SHALL never be logged or shown in an error.

#### Scenario: A Reality XHTTP link with extra parameters
- **WHEN** the owner adds `vless://<uuid>@xn--<domain>:2?encryption=none&security=reality&type=xhttp&mode=auto&path=/&host=&fp=chrome&pbk=…&sid=…&sni=…&spx=…&extra=…&x_padding_bytes=100-1000&support-x25519mlkem768=true#<emoji>`
- **THEN** the console builds a VLESS outbound with Reality and an `xhttp` transport, ignoring the other parameters

#### Scenario: sing-box has no XHTTP
- **WHEN** the installed sing-box refuses the transport at its check
- **THEN** the page says that this sing-box version does not support XHTTP links and asks for a ws, grpc, httpupgrade or tcp link of the same server, and the old route stays

### Requirement: CON-359 A lost route reconnects by itself
When the active route is lost (its checks fail `network_failures` times, or sing-box exits), the console SHALL start
it again by itself after the waits in `network_retry` (2, 5, 10, 30, then 60 seconds each time) until a check passes.
The page SHALL show "Retrying (attempt N)" in the status pill and the header's signal.

#### Scenario: A miss
- **WHEN** one check fails
- **THEN** the next check runs after the first wait (2 seconds), not after the full interval

#### Scenario: Reset
- **WHEN** the owner presses Reset while it is retrying
- **THEN** the route starts again at once and the attempts count from the start

#### Scenario: The server comes back
- **WHEN** the route drops and the server answers again after 20 seconds
- **THEN** the console tried after 2, 5 and 10 seconds, the page showed attempts 1 to 3, and it turns green without a press

#### Scenario: Stop
- **WHEN** the owner presses Stop while it is retrying
- **THEN** no more tries run and the state is Off
