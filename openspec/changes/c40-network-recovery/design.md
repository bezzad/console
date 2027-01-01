# Design

- One connection is in use at a time, so "per connection" is the one in use. Work on a local model never waits for it. The console
  never moves to another connection or around it by itself.
- The tunnel program keeps running between two starts, and the check runs every `network_interval`. So a server that comes back is
  seen within that time, and the new starts (at most one each 60 seconds) are for a program that hangs.
- "Connected" for the queue is: a check passed since the start, and the route was not lost since. One missed check holds nothing.
- The cut task uses the normal queue: one record, one lease, priorities, prerequisites and `thread_max` hold. So it is never sent
  twice, and a restart keeps it. The record of a main session is in `resume`, like that of a usage limit, with `net`.
- Only the words of an engine for a lost connection count, never an HTTP status, a limit, a refused sign-in or an exit of the
  program, and only while a connection of the console is on.
- The same task is cut `resume_tries` times in a row with no loss of the connection in between: then it is not the connection, and
  it fails with that reason.
