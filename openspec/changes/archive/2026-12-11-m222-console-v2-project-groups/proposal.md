# m222: Console v2: project groups

## Why
Difference 7 of the final audit (`console-v2/m213/audit.md`): in the approved prototype the Projects list is a Pinned group
over All projects, each row tall, with the name over its threads line. The app's row was crowded: its gear took room and the
line "No active thread" wrapped in a narrow column.

## What changes
- CON-176 (added): the Pinned and All projects groups (already drawn since CON-165) are kept; a row is taller, its gear
  shows only on hover or focus where there is a mouse (always on a touch screen), and the threads line is never cut.

## Not changed
What Pin, the gear, a tap on a row and New project do; the filters; archived projects.

## New settings
None.
