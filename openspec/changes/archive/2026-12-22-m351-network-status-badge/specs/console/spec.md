## MODIFIED Requirements

### Requirement: CON-355 The network page follows the settings design
Settings › Network SHALL be sections of boxes like Devices, with no card around them and no status section: the connections box (a head row with Test ping and New and no count, then one row per connection, then the scope note), the program row and the log. Every row and note SHALL have the box's own padding, and dividers SHALL run edge to edge only between rows. Spacing SHALL use the console's tokens.

#### Scenario: Phone
- **WHEN** the page opens at 320 px
- **THEN** no text touches a box edge, the rows keep one padding and nothing scrolls sideways

#### Scenario: No connections
- **WHEN** the list is empty
- **THEN** one padded line says so inside the connections box

### Requirement: CON-358 V2Ray links in their common forms
The link reader SHALL accept VLESS, VMess, Trojan and Shadowsocks links with Reality or TLS and the tcp, ws, grpc,
http, httpupgrade, quic or xhttp transport. It SHALL ignore parameters it does not use, allow an empty host or flow,
a punycode domain and any port from 1 to 65535. A transport that the installed sing-box cannot run SHALL get one short
sentence that names it (XHTTP, or "this link's transport"), never only "not valid" and never with sing-box's own words.
The link SHALL never be logged or shown in an error.

#### Scenario: A Reality XHTTP link with extra parameters
- **WHEN** the owner adds `vless://<uuid>@xn--<domain>:2?encryption=none&security=reality&type=xhttp&mode=auto&path=/&host=&fp=chrome&pbk=…&sid=…&sni=…&spx=…&extra=…&x_padding_bytes=100-1000&support-x25519mlkem768=true#<emoji>`
- **THEN** the console builds a VLESS outbound with Reality and an `xhttp` transport, ignoring the other parameters

#### Scenario: sing-box has no XHTTP
- **WHEN** the installed sing-box refuses the transport at its check
- **THEN** the page says in one sentence that XHTTP links do not work with sing-box and to use a ws, grpc, httpupgrade or tcp link of the same server, the old route stays, and sing-box's own words are only in the network log

### Requirement: CON-424 Stable connection rows
Each connection SHALL place kind, ping and whether it is in use in one wrapping group below the name. Head actions SHALL share a centre line where they fit and wrap as buttons. The list SHALL accept more than ten entries by default.

#### Scenario: Phone
- **WHEN** an active and idle connection have different name lengths
- **THEN** their badge groups share the same starting edge and the header has no count

## ADDED Requirements

### Requirement: CON-427 One network status badge
Settings › Network SHALL show the state (Off, Connecting, Connected, No traffic, Retrying, Stopped, Offline or no answer) in exactly one badge beside the page's title, and nowhere else on the page. The active connection's row SHALL hold the reason of a problem, Reset and Stop. The other settings pages SHALL not show the badge.

#### Scenario: Off
- **WHEN** no connection is in use
- **THEN** the badge says Off once, no row has a reason or Reset, and there is no Connection status section

#### Scenario: A stopped route
- **WHEN** the route stopped
- **THEN** the badge is a red "Stopped", and the active connection's row says why and offers Reset

#### Scenario: Narrow phone
- **WHEN** the badge does not fit beside the title at 320 px
- **THEN** it stands under the title on the title's own edge and nothing scrolls sideways

### Requirement: CON-428 Plain words from sing-box
The console SHALL cut terminal colour and control codes from sing-box's output before it is shown or written to the network log, and from older log lines when they are read.

#### Scenario: A coloured refusal
- **WHEN** sing-box writes `ESC[31mFATAL ESC[0m[0000] decode config at stdin: …`
- **THEN** the page and the log hold the words without `[31m` or `[0m`
