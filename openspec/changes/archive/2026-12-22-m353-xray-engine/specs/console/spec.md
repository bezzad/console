## MODIFIED Requirements

### Requirement: CON-358 V2Ray links in their common forms
The link reader SHALL accept VLESS, VMess, Trojan and Shadowsocks links with Reality or TLS and the tcp, ws, grpc,
http, httpupgrade, quic or xhttp transport. It SHALL ignore parameters it does not use, allow an empty host or flow,
a punycode domain and any port from 1 to 65535. A transport that the connection's program cannot run SHALL get one short
sentence that names it, never only "not valid" and never with the program's own words.
The link SHALL never be logged or shown in an error.

#### Scenario: A Reality XHTTP link with extra parameters
- **WHEN** the owner adds `vless://<uuid>@xn--<domain>:2?encryption=none&security=reality&type=xhttp&mode=auto&path=/&host=&fp=chrome&pbk=…&sid=…&sni=…&spx=…&extra=…&x_padding_bytes=100-1000&support-x25519mlkem768=true#<emoji>`
- **THEN** the console builds a VLESS outbound with Reality and an `xhttp` transport that keeps `extra` and `spx` (CON-432), ignoring the other parameters

#### Scenario: sing-box has no XHTTP
- **WHEN** a link uses XHTTP, which the installed sing-box does not have
- **THEN** Xray runs it (CON-431); for another transport that sing-box refuses, the page says in one sentence that this link's transport does not work, the old route stays, and sing-box's own words are only in the network log

## ADDED Requirements

### Requirement: CON-431 The link picks its program
The console SHALL run a connection with the XHTTP transport (`xhttp` or `splithttp`) on Xray and every other V2Ray or SSH
connection on sing-box, with no choice for the owner. Xray SHALL run as sing-box does: a listener on 127.0.0.1 with a free
random port, its config on stdin and never in an argument or a file, `network_direct` hosts direct, no OS route changed.
Checks, retries, Stop, Reset, restore after a restart, ping and the log SHALL work the same for both.

#### Scenario: Other links stay
- **WHEN** a ws, grpc, httpupgrade, http, quic or tcp link is used with Xray installed
- **THEN** sing-box runs it with the same config as before

#### Scenario: Switch between programs
- **WHEN** a sing-box connection runs and the owner presses Use on an XHTTP one
- **THEN** sing-box ends before Xray starts, two never run at once, and the proxy address of running Claude and Codex processes stays the same

#### Scenario: Console restart
- **WHEN** the console starts with an XHTTP connection in use
- **THEN** Xray starts again and the real check decides the state

### Requirement: CON-432 XHTTP link options
For an XHTTP link the reader SHALL keep host, path, mode, `extra`, flow, `encryption` and Reality's sni, fp, pbk, sid, spx
and pqv. `extra` SHALL be a JSON object, URL-encoded once or more, up to `network_extra_decodes` (2) further decodes and
`network_extra_kb` (16) in size. Only XHTTP's client options SHALL pass from it: never a listener, file, socket option,
dialer or certificate. An `extra` that is not a JSON object SHALL be refused with a sentence that names it.

#### Scenario: Encoded twice
- **WHEN** a link holds the same `extra` encoded once or twice
- **THEN** both give the same connection

#### Scenario: Broken extra
- **WHEN** `extra` is not valid JSON after the last decode, or is too large
- **THEN** nothing is saved and the page says the link's `extra` part is not valid, without showing any of it

#### Scenario: Empty host
- **WHEN** `host=` is empty
- **THEN** the link is accepted and the config has no host

### Requirement: CON-433 Xray beside sing-box
Settings › Network SHALL show one row each for sing-box and Xray: its version or "not installed", and Install or Update,
with the progress, time limits and errors of CON-426 on the pressed button. Xray SHALL come only from the latest stable
XTLS/Xray-core release for this OS and CPU, only on the owner's press, without elevation, and only after its SHA-256
matches the release's digest. One install SHALL run at a time.

#### Scenario: Archive
- **WHEN** the verified archive is opened
- **THEN** only the one program file is read, a link or another path is refused, and it runs its version before it replaces the old program

#### Scenario: Digest does not match
- **WHEN** the downloaded archive's SHA-256 differs from the release's
- **THEN** nothing from it runs or is installed, the earlier program stays and the log says so

#### Scenario: XHTTP link without Xray
- **WHEN** the owner adds an XHTTP link and Xray is not installed
- **THEN** the connection is saved but not in use, its row says in one sentence that it needs Xray with an Install Xray button, and there is no error

#### Scenario: Xray without sing-box
- **WHEN** only Xray is installed
- **THEN** an XHTTP connection works

### Requirement: CON-434 Remove a network program
Each program row SHALL offer Remove for the console's own copy, never for one on PATH. It SHALL ask in the console's dialog
and name the saved connections that will not work without it. While the connection in use runs on it, Remove SHALL be
refused by the page and by the console, naming that connection and asking to stop or switch first.

#### Scenario: In use
- **WHEN** the owner presses Remove on the program of the connection in use
- **THEN** the dialog says which connection uses it, nothing is removed and the tunnel stays up

#### Scenario: Saved connections need it
- **WHEN** idle connections need the program and the owner confirms
- **THEN** the program goes, the connections stay in the list and offer Install again
