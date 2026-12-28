## REMOVED Requirements

### Requirement: CON-501 The gateway's token
**Reason**: The owner decided that any app on this computer can use the gateway. The token only made it harder.
**Migration**: None. A program that still sends the token works; CON-544 takes its place.

## ADDED Requirements

### Requirement: CON-544 The gateway needs no token
Any program on this computer SHALL be able to use the gateway while it is on, with no token or login. An `Authorization` header SHALL be ignored and never logged. The console SHALL make no token for the gateway, and SHALL delete the `gateway.token` of an older version at its start. Only the calls of the gateway's API get in without the console's lock; CON-502 and CON-503 SHALL hold for each.

#### Scenario: No header
- **WHEN** a program on this computer posts a request and reads it with no `Authorization` header
- **THEN** it gets 202 and then the answer

#### Scenario: An old header
- **WHEN** a call has the token of an older version, a wrong one or two `Authorization` headers
- **THEN** it works in the same way, and no log has the header

#### Scenario: The old file
- **GIVEN** a `gateway.token` of the version before
- **WHEN** the console starts
- **THEN** the file is gone, and the other files, also one that a link leads to, are as before
- **AND** a missing file is no error

## MODIFIED Requirements

### Requirement: CON-467 Every request needs the passkey's time
With `auth dalan` the console SHALL answer a request only when it carries `X-Dalan-Auth-Time` (SITE-37) with a whole number above 0; otherwise 401. This SHALL hold for the page, its files, the API, streams and uploads, also with a good cookie and while the last answer of the public address (CON-26) still counts. The only exception is the AI Gateway's own port, for the calls of its API and nothing else (CON-544).

#### Scenario: The passkey is turned off
- **GIVEN** an open console with a good cookie
- **WHEN** the owner runs `dalan passkey off mypc` and the page sends its next request
- **THEN** it gets 401

#### Scenario: The owner with the passkey
- **WHEN** the owner opens the console, reads a stream, saves a setting and uploads a file
- **THEN** each request is answered

### Requirement: CON-500 The AI Gateway has a port of its own
The console SHALL offer the API of `docs/AI-GATEWAY.md` on 127.0.0.1 only, on `gateway_port`, only while `gateway_on` (off by default) and the console are on. That port SHALL serve no other route of the console, and the console's own port SHALL not serve the API. A port in use SHALL be shown in Settings and tried again; the console SHALL go on and SHALL never take another port. Turning it off SHALL close the port at once and cancel every open request.

#### Scenario: Off after an install
- **WHEN** a new console starts
- **THEN** nothing listens on `gateway_port`

#### Scenario: Two doors
- **GIVEN** the gateway is on
- **WHEN** a request asks the gateway for `/api/state`, `/` or `/sse/term`, and one with a right cookie asks the console's port for `/api/v1/ai/requests`
- **THEN** each gets 404

#### Scenario: Port in use
- **GIVEN** another program has the port
- **WHEN** the owner turns the gateway on
- **THEN** the console works, Settings says that the port is in use, and the gateway opens when the port is free

#### Scenario: Turned off
- **GIVEN** a running and a queued request
- **WHEN** the owner turns the gateway off
- **THEN** both are `cancelled` with `gateway_off` and the port is closed

### Requirement: CON-502 No web page and no tunnel
The gateway SHALL refuse with 403, before it reads the body: a `Host` that is not `127.0.0.1` or `localhost` with its port, any `Origin` or `Sec-Fetch-*` header, and any `Forwarded`, `Via`, `X-Forwarded-*`, `X-Dalan-*` or `X-Tunnel-Proof` header. It SHALL never send a CORS header or read or set a cookie.

#### Scenario: A web page
- **WHEN** a call has an `Origin` header, also `null` or the gateway's own address
- **THEN** it gets 403 `browser_refused` with no `Access-Control-*` header

#### Scenario: DNS rebinding
- **WHEN** a call has the `Host` `evil.example:8793`, `127.0.0.1` with another port, or none
- **THEN** it gets 403 `host_refused`

#### Scenario: Through a tunnel
- **WHEN** a call has one of the headers of a proxy, even empty
- **THEN** it gets 403 `forwarded_refused`

### Requirement: CON-503 Limits before work
The gateway SHALL limit connections at once, the time to send a call, the body, new requests and other calls per minute, and waiting requests, each by a setting. Over a limit it SHALL answer 413 or 429 with its code, start nothing and keep nothing. A body that is not `application/json` SHALL get 415.

#### Scenario: Too big
- **WHEN** a POST says a `Content-Length` over `gateway_body_kb`
- **THEN** it gets 413 `body_too_large` and the body is not read

#### Scenario: Queue full
- **GIVEN** `gateway_queue_max` requests wait
- **WHEN** one more comes
- **THEN** it gets 429 `queue_full` with `Retry-After`, and no chat is made

#### Scenario: Someone guesses
- **WHEN** a program sends many calls with a wrong `Authorization` header
- **THEN** each works as one with none, only the limits of every call count, and the log has no line about it

#### Scenario: A slow caller
- **WHEN** a call is not whole after `gateway_read_timeout` seconds
- **THEN** its connection is closed

### Requirement: CON-516 Settings of the gateway
Settings › AI Gateway SHALL have a switch, the port, the state (on, off, port in use), one sentence that any app on this computer can use the gateway while it is on, and which engines passed the check (CON-519). `console gateway` SHALL show whether it is on and its address, and SHALL switch it, set the port and set each `gateway_*` limit. The page's routes SHALL be behind the console's lock and CSRF check.

#### Scenario: Turn on
- **WHEN** the owner turns the switch on
- **THEN** the port answers, and the page shows the address and who can use it

#### Scenario: Without the lock
- **WHEN** a call to `/api/gateway` has no login of the console
- **THEN** it gets 401

#### Scenario: A wrong port
- **WHEN** the owner sets the console's own port, or 80
- **THEN** it is refused and the old one stays

### Requirement: CON-517 No secret in a log
No log, error or report of the console SHALL have an `Authorization` header of a call, a prompt, a system prompt, a title or an answer of a request. The activity log SHALL have for each request its id, source, engine, model, account, status, error code and sizes, and each change of the switch and port.

#### Scenario: Look for them
- **GIVEN** a request with a marked prompt, title and answer, and a call with a marked `Authorization` header
- **WHEN** the activity log, the errors of the health check and stderr are read
- **THEN** none of the marked texts is there, and the request's id is

### Requirement: CON-542 Account and project choices
`GET /api/v1/ai/options` SHALL list accounts with name, engine and usability and, only while enabled, project names. It SHALL expose no path, email or token. The usual Host, browser, proxy and rate checks SHALL apply.

#### Scenario: Untrusted call
- **WHEN** a browser, a proxy or a call with a wrong `Host` asks for choices
- **THEN** no choices are returned
