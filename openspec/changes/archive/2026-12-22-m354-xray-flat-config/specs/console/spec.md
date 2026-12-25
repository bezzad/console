## MODIFIED Requirements

### Requirement: CON-365 An error says its cause
When sing-box or Xray refuses a config, the toast SHALL be one short sentence that names the program and points to Log.
The program's own words SHALL be only in the network log, up to 2000 characters, with the server, id, keys and path
masked. A failed server install step SHALL name its step and error. VMess or VLESS over TCP with V2Ray's fake HTTP header
SHALL be refused by name. No error SHALL blame the sing-box installation when the cause is elsewhere.

#### Scenario: A refused config
- **WHEN** the program's check refuses a new connection
- **THEN** the toast says in one sentence that the program did not accept it and that the reason is in Log, the answer to the page holds none of the program's words, and the old route stays

## ADDED Requirements

### Requirement: CON-435 A config that current Xray accepts
The console SHALL write Xray's outbound in its flat form (`address`, `port` and the user's fields directly in `settings`)
and only fields that the latest stable Xray and the oldest supported one (v26.10.21) both read. A connection saved by an
earlier console SHALL work without being added again. An imported Xray JSON SHALL be read in the nested and the flat form.
CI SHALL run the real program at the latest stable release and at the oldest supported version.

#### Scenario: The latest official release
- **WHEN** CI adds a VLESS, Reality and XHTTP link (empty host, path `/`, mode `auto`, `extra` encoded twice, fp, sni, pbk, sid, spx) on the latest stable Xray
- **THEN** Xray accepts the config and a page loads through the connection

#### Scenario: Saved before the update
- **GIVEN** a connection that console 2.206.0 saved
- **WHEN** the owner updates the console and presses Use
- **THEN** it runs on Xray v26.12.22 with no change by the owner

### Requirement: CON-436 An Xray that is too old
When the installed Xray is older than the oldest supported version, an XHTTP connection SHALL be saved but not put in use,
and its row SHALL say in one sentence that it needs a newer Xray, with the Update Xray button. Use SHALL be refused with
the same sentence, and the route in use SHALL stay.

#### Scenario: Old Xray
- **GIVEN** Xray v26.3.27 is installed
- **WHEN** the owner adds an XHTTP link
- **THEN** it is in the list, not in use, with "press Update Xray" and that button; after the update Use works
