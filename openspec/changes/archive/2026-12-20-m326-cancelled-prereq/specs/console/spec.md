## MODIFIED Requirements

### Requirement: CON-144 A task waits for its prerequisites
A task with `after` SHALL stay blocked until the latest task of each named thread is done or cancelled, whatever its
priority. A failed or stopped prerequisite SHALL keep it blocked. A hand that makes a cycle, or names an unknown
thread, SHALL be refused and the main session told why.

#### Scenario: B after A
- **GIVEN** `B` was handed with `after: ["A"]` and a high priority
- **WHEN** `A` still works
- **THEN** `B` is blocked, and it starts only after `A` is done

#### Scenario: A cycle
- **WHEN** a hand would make `A` wait for `B` and `B` wait for `A`
- **THEN** nothing new is queued and the main session gets a console message about the cycle

## ADDED Requirements

### Requirement: CON-337 A cancelled prerequisite frees its tasks
A cancel SHALL drop a task for good: the tasks that waited for it SHALL no longer wait and SHALL start in their turn. The
cancel's result told to the main session SHALL say so.

#### Scenario: B after a cancelled A
- **GIVEN** `B` waits for `A`, and `A` works
- **WHEN** the main session cancels `A`
- **THEN** it is told the waiting tasks no longer wait, and `B` starts
