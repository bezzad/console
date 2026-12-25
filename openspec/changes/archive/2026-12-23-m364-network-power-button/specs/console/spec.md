## ADDED Requirements

### Requirement: CON-444 One button starts and stops a connection
Each connection in Settings › Network SHALL have exactly one icon button that starts and stops it, in place of Use, Stop
and Reset: play when it is off, a turning ring while it connects or retries, and a red stop only while its tunnel runs, as
the console's status says. It SHALL keep one place and the size of the row's other icon buttons, and its tooltip and
accessible name SHALL say what a press does. The play icon SHALL not be mirrored in Persian.

#### Scenario: Reduced motion
- **WHEN** the visitor asks for reduced motion and a connection connects
- **THEN** the ring stands still and `aria-busy` says it is busy

#### Scenario: The program is missing
- **GIVEN** a connection that waits for its program (CON-433, CON-436)
- **THEN** its row has the install button and no play

#### Scenario: Start
- **GIVEN** a connection that is off
- **WHEN** the owner presses play
- **THEN** the button shows connecting, off until the console answers, and becomes a red stop when the check passes

#### Scenario: Cancel
- **WHEN** the owner presses the button while the connection connects or retries
- **THEN** the route is Off, no more tries run, and the button is play again

#### Scenario: Another connection is on
- **GIVEN** connection A is on
- **WHEN** the owner presses play on B
- **THEN** the console switches as CON-370 says, and A shows play

#### Scenario: The start is refused
- **WHEN** the console refuses to start B while A runs
- **THEN** a toast says why, B shows play and A still shows stop

#### Scenario: The route stopped
- **GIVEN** a route that stopped (CON-366, CON-373)
- **THEN** its button is play, its reason stays, and a press starts it again from zero

#### Scenario: The tunnel runs, but no AI answers
- **WHEN** the check says only one AI works, none works, or no traffic passes
- **THEN** the button is stop, the reason stays, and the badge does not say Connected

## MODIFIED Requirements

### Requirement: CON-341 Connection checks and recovery
The console SHALL check the active route roughly every ten seconds and show green, orange or red status in Settings and the header.

#### Scenario: Lost connection
- **WHEN** checks fail repeatedly
- **THEN** automatic resets back off until success and the owner can cancel or start again at once (CON-444)

### Requirement: CON-345 Several network connections
Settings › Network SHALL keep a list of connections (name, type V2Ray, SSH or System proxy, state) with New, Edit, Delete and one start and stop button (CON-444). At most one SHALL be the active route of Claude Code, Codex and usage reads, none means Off. Only a positive `network_profiles` SHALL limit the list. Zero (default) means unlimited. Hosts in `network_direct` (default `dalanet.ir,dalans.ir`) SHALL never use the route.

#### Scenario: Add and switch
- **WHEN** the owner adds a second connection and it passes its check
- **THEN** it becomes the active route and the first one stays in the list, ready to start again

#### Scenario: Delete the active connection
- **WHEN** the owner deletes the active connection and confirms
- **THEN** the route turns Off and no other connection is changed

#### Scenario: Limit
- **WHEN** a positive limit is configured and the list already holds `network_profiles` connections
- **THEN** a new one is refused with a clear reason and nothing changes

#### Scenario: Earlier connection
- **WHEN** the console starts with the single connection of m327
- **THEN** it shows as one connection in the list, active when it was in use

### Requirement: CON-359 A lost route reconnects by itself
When the active route is lost (its checks fail `network_failures` times, or sing-box exits), the console SHALL start
it again by itself after the waits in `network_retry` (2, 5, 10, 30, then 60 seconds each time) until a check passes.
The page SHALL show "Retrying (attempt N)" in the status pill and the header's signal.

#### Scenario: A miss
- **WHEN** one check fails
- **THEN** the next check runs after the first wait (2 seconds), not after the full interval

#### Scenario: Reset
- **WHEN** the owner cancels the retries and presses play
- **THEN** the route starts again at once and the attempts count from the start

#### Scenario: The server comes back
- **WHEN** the route drops and the server answers again after 20 seconds
- **THEN** the console tried after 2, 5 and 10 seconds, the page showed attempts 1 to 3, and it turns green without a press

#### Scenario: Stop
- **WHEN** the owner presses the button (CON-444) while it is retrying
- **THEN** no more tries run and the state is Off

### Requirement: CON-364 The network never locks the console
No network request SHALL wait for another network action for more than a few seconds. Installs and SSH setups SHALL
hold no lock and a status read SHALL take none, so start, stop and New work during an install or a retry. Stopping
sing-box and the console's own exit SHALL never wait on each other. The page SHALL give up on an answer after 20
seconds and say so.

#### Scenario: No answer
- **WHEN** a status read gets no answer
- **THEN** the page says "Console not answering", not Offline, and asks again

#### Scenario: Add while a route runs
- **WHEN** the owner adds a connection while another one runs
- **THEN** the old sing-box stops, the new one starts, and every following request answers at once

#### Scenario: Stop during a server install
- **WHEN** the owner presses Stop while an SSH setup installs
- **THEN** the route is Off at once and the install goes on; a second setup is refused with "an install is running"

### Requirement: CON-366 A route that keeps crashing stops
When sing-box ends by itself, or cannot start, `network_crashes` times in a row with no passed check, the console SHALL
stop the route, closed, with no more tries, and the page SHALL show a red "Stopped" with the count, the exit code and
sing-box's cleaned last line. Play (CON-444) SHALL start it again from zero. This bounds CON-359.

#### Scenario: A link sing-box cannot hold
- **GIVEN** `network_crashes` is 5
- **WHEN** sing-box ends at each start
- **THEN** after the fifth end the status is Stopped with the reason, and no sixth start runs until the owner presses play

### Requirement: CON-370 A clean switch between connections
One worker SHALL start and stop sing-box. Starting another connection SHALL stop the running sing-box, wait until it has
ended, and only then start the new one; two sing-box routes SHALL never run at once and a retry of the old route SHALL
never start after the switch. No network lock SHALL be held while sing-box stops or starts. A failed new start SHALL
show its state and reason (Retrying, then Stopped per CON-366), and the page SHALL stay free.

#### Scenario: Use while another runs
- **GIVEN** connection A is in use
- **WHEN** the owner presses play on B
- **THEN** the log shows A's sing-box stopped before B's starts, and at no time do two run

#### Scenario: The new start fails
- **WHEN** B's sing-box ends at once
- **THEN** A stays stopped, B is Retrying and then Stopped with its reason, and every request still answers at once

### Requirement: CON-372 Claude and Codex take the route, Dalan never does
While a connection is on, every Claude Code and Codex process of the console SHALL get the proxy variables with one
loopback address and `NO_PROXY` with the `network_direct` hosts. It SHALL be an `http://` address
that keeps its port as long as the console runs. sing-box SHALL send the `network_direct` hosts direct. After Stop new
processes SHALL get no proxy variables, and the address SHALL lead straight out for those that still have it.

#### Scenario: Use another connection
- **WHEN** a Claude terminal runs and the owner presses play on another connection
- **THEN** its proxy address still answers and leads to the new route

#### Scenario: Stop
- **WHEN** the owner stops the network
- **THEN** the next Claude and Codex turns have no proxy variables

#### Scenario: A turn that runs while the owner presses Stop
- **GIVEN** a Claude in the middle of a turn that started on the connection
- **WHEN** the owner presses Stop
- **THEN** its next request through the same address goes out direct, and after another start through the new connection

#### Scenario: The connection is on but down
- **WHEN** the tunnel of the connection in use is down
- **THEN** the address stays closed and nothing goes out direct

#### Scenario: A SOCKS system proxy
- **GIVEN** the system proxy is a SOCKS one, which Claude Code does not support
- **WHEN** the owner uses System proxy
- **THEN** Claude and Codex still get an `http://` address

### Requirement: CON-373 A dead tunnel stops with its reason
When `network_dead` retries in a row end with no passed check, the console SHALL stop the route, closed, with no more
tries; the page SHALL show a red "Stopped" with the number of tries and the last reason, and `network.log` SHALL hold
the same line without a link, UUID, key or password. Play (CON-444) SHALL start it again from zero. No network lock SHALL
be held while sing-box stops, and the page SHALL stay free.

#### Scenario: The server never carries traffic
- **GIVEN** `network_dead` is 5
- **WHEN** every check fails
- **THEN** after the fifth retry the status is Stopped with "no traffic passed after 5 tries" and the reason

#### Scenario: Traffic passes, but no AI
- **WHEN** `network_probe` answers through the tunnel and the AI addresses do not
- **THEN** the route is not restarted or stopped; it stays up and is checked every `network_interval`

### Requirement: CON-427 One network status badge
Settings › Network SHALL show the state (Off, Connecting, Connected, Only Claude or Codex works, Neither works, No traffic, Retrying, Stopped, Offline or no answer) in exactly one badge beside the page's title, and nowhere else on the page. The active connection's row SHALL hold the reason of a problem beside its button (CON-444). The other settings pages SHALL not show the badge.

#### Scenario: Off
- **WHEN** no connection is in use
- **THEN** the badge says Off once, no row has a reason, and there is no Connection status section

#### Scenario: A stopped route
- **WHEN** the route stopped
- **THEN** the badge is a red "Stopped", and the active connection's row says why and offers play

#### Scenario: Narrow phone
- **WHEN** the badge does not fit beside the title at 320 px
- **THEN** it stands under the title on the title's own edge and nothing scrolls sideways

### Requirement: CON-431 The link picks its program
The console SHALL run a connection with the XHTTP transport (`xhttp` or `splithttp`) on Xray and every other V2Ray or SSH
connection on sing-box, with no choice for the owner. Xray SHALL run as sing-box does: a listener on 127.0.0.1 with a free
random port, its config on stdin and never in an argument or a file, `network_direct` hosts direct, no OS route changed.
Checks, retries, start, stop, restore after a restart, ping and the log SHALL work the same for both.

#### Scenario: Other links stay
- **WHEN** a ws, grpc, httpupgrade, http, quic or tcp link is used with Xray installed
- **THEN** sing-box runs it with the same config as before

#### Scenario: Switch between programs
- **WHEN** a sing-box connection runs and the owner presses play on an XHTTP one
- **THEN** sing-box ends before Xray starts, two never run at once, and the proxy address of running Claude and Codex processes stays the same

#### Scenario: Console restart
- **WHEN** the console starts with an XHTTP connection in use
- **THEN** Xray starts again and the real check decides the state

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
- **WHEN** the owner updates the console and presses play
- **THEN** it runs on Xray v26.12.22 with no change by the owner

### Requirement: CON-436 An Xray that is too old
When the installed Xray is older than the oldest supported version, an XHTTP connection SHALL be saved but not put in use,
and its row SHALL say in one sentence that it needs a newer Xray, with the Update Xray button. A start SHALL be refused with
the same sentence, and the route in use SHALL stay.

#### Scenario: Old Xray
- **GIVEN** Xray v26.3.27 is installed
- **WHEN** the owner adds an XHTTP link
- **THEN** it is in the list, not in use, with "press Update Xray" and that button; after the update play works
