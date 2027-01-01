## RENAMED Requirements

- FROM: `### Requirement: CON-366 A route that keeps crashing stops`
- TO: `### Requirement: CON-366 A route that keeps crashing is tried again`
- FROM: `### Requirement: CON-373 A dead tunnel stops with its reason`
- TO: `### Requirement: CON-373 A dead tunnel is never given up`

## MODIFIED Requirements

### Requirement: CON-359 A lost route reconnects by itself
When the active route is lost (its checks fail `network_failures` times, or sing-box exits), the console SHALL start
it again by itself after the waits in `network_retry` (2, 5, 10, 30, then 60 seconds each time) until a check passes or the
owner stops it. Checks SHALL go on between two starts, so a server that answers again is seen within `network_interval`.
A check that began before the wait was over SHALL never cause the next start, however late it ends: the program had only
just started.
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

#### Scenario: Hours later
- **WHEN** the server answers again after many failed tries
- **THEN** the route turns green without a press, and one tunnel program runs

#### Scenario: A slow check right after a start
- **WHEN** a check begins as the tunnel program starts, fails, and ends after the next try is due
- **THEN** the program is checked again before it is started again

#### Scenario: Stop
- **WHEN** the owner presses the button (CON-444) while it is retrying
- **THEN** no more tries run and the state is Off

### Requirement: CON-366 A route that keeps crashing is tried again
When sing-box ends by itself, or cannot start, the console SHALL try it again as in CON-359, with no last try. Until a
check passes the status SHALL hold the exit code and sing-box's cleaned last line as its reason.

#### Scenario: A link sing-box cannot hold
- **WHEN** sing-box ends at each start
- **THEN** the status is Retrying with the exit code and the last line, and each next start waits as `network_retry` says

#### Scenario: It holds again
- **WHEN** a later start stays up and its check passes
- **THEN** the route is Connected without a press

### Requirement: CON-370 A clean switch between connections
One worker SHALL start and stop sing-box. Starting another connection SHALL stop the running sing-box, wait until it has
ended, and only then start the new one; two sing-box routes SHALL never run at once and a retry of the old route SHALL
never start after the switch. No network lock SHALL be held while sing-box stops or starts. A failed new start SHALL
show its state and reason (Retrying, CON-366), and the page SHALL stay free.

#### Scenario: Use while another runs
- **GIVEN** connection A is in use
- **WHEN** the owner presses play on B
- **THEN** the log shows A's sing-box stopped before B's starts, and at no time do two run

#### Scenario: The new start fails
- **WHEN** B's sing-box ends at once
- **THEN** A stays stopped, B is Retrying with its reason, and every request still answers at once

### Requirement: CON-373 A dead tunnel is never given up
While no check passes, the route SHALL stay closed and Retrying with the last reason, and `network.log` SHALL hold each try
and each new reason once, without a link, UUID, key or password. A route SHALL be restarted only when the tunnel itself
carries nothing, never for an AI's answer.

#### Scenario: The server never carries traffic
- **WHEN** every check fails
- **THEN** the status is never Connected, the tries go on, and nothing goes out direct

#### Scenario: Traffic passes, but no AI
- **WHEN** `network_probe` answers through the tunnel and the AI addresses do not
- **THEN** the route is not restarted or stopped; it stays up and is checked every `network_interval`

## ADDED Requirements

### Requirement: CON-620 A turn the network cut is no failure
When Claude or Codex ends a turn of a thread's task because its connection was lost, while a connection of the console is on,
the task SHALL go back to the queue and go on after `resume_backoff` seconds (doubled each time, at most 15 minutes). Any other
end SHALL be judged as before. After `resume_tries` cuts in a row with no loss of the connection seen between them it SHALL fail.

#### Scenario: Ends that are judged as before
- **WHEN** a turn ends on a usage limit, a refused sign-in, an error status, a stop, a question or a wait for work outside, or the
  connection or the project's automatic resume is off
- **THEN** nothing of this rule applies

#### Scenario: Cut in the middle
- **GIVEN** a worker in a turn
- **WHEN** the tunnel breaks and Claude says "Connection lost mid-response"
- **THEN** its task is queued, not failed, and the main session is not told of a failure

#### Scenario: The server's own error
- **WHEN** Claude ends with "API Error: 500"
- **THEN** the thread fails as before

#### Scenario: Not the connection
- **WHEN** the same task is cut `resume_tries` times while every check passes
- **THEN** it fails, and the main session hears it once

### Requirement: CON-621 Cut work goes on once
When the connection is back, the console SHALL send each cut task once to its own session, told to check what was already done,
by the queue's own order and places. It SHALL be kept over a restart of the console. Work that was cancelled, stopped or closed meanwhile
SHALL NOT go on. Work that ends at the same moment SHALL each be told to the main session, also when its chat is closed: all who
open one session at once get the same chat.

#### Scenario: Three workers and a restart
- **GIVEN** three cut workers, `thread_max` 2, and a restart of the console in the outage
- **WHEN** the connection is back
- **THEN** each goes on once, at most two at a time, and the main session hears each end once

#### Scenario: Two end together
- **GIVEN** a main session whose chat is closed
- **WHEN** two threads end at the same moment
- **THEN** one chat of it opens, and it hears both

#### Scenario: It comes and goes
- **WHEN** the connection is lost again each time the task goes on
- **THEN** each try waits for a passed check, and the task is never given up

### Requirement: CON-622 No online work on a lost connection
While a connection is on, a task that needs the network SHALL start only after a check passed since the connection was started
or lost; until then it SHALL wait in the queue and take no place. A task on a local model SHALL NOT wait. A task
that a lost connection cut SHALL go on only through a connection that passed a check, never direct, also after Stop.

#### Scenario: A new task in an outage
- **WHEN** the main session gives a task while the route is Retrying
- **THEN** it waits, and it starts when a check passes

#### Scenario: Stop in an outage
- **WHEN** the owner stops the connection while a cut task waits
- **THEN** the connection stays off, and the task waits until one is on and passed a check

### Requirement: CON-623 The main session goes on after an outage
When the network cuts a turn of a project's main session, with automatic resume and a connection on, the console SHALL keep that in the
store and, after the connection is back, tell the session once to go on, with the queue. A turn of it that ends otherwise SHALL
clear it. It SHALL NOT count as a usage limit.

#### Scenario: The connection is back
- **GIVEN** a main session whose turn was cut, and a restart of the console
- **WHEN** a check passes
- **THEN** it hears once that the connection is back
