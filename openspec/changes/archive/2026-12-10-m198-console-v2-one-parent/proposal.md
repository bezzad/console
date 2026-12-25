# m198: Console v2: one main session per project

## Why
Step 5 of the Console v2 plan (owner-approved 2026-12-10; plan, audit and decisions in `design.md` and `tasks.md`
here, carried on from m197). Today any non-thread chat of a project orchestrates, so a project can have many parents
and their queues. The approved design and spec 07 have one main (parent) session per project, with its threads under
it.

## What changes
- CON-152 (planned): each project has one main session: the console keeps which session is the project's main one;
  a new chat in a project opens that main session (or makes it once), and only it hands tasks to threads. Older
  sessions of the project stay as they are (nothing is deleted or merged).

## Kept as shipped
The queue (CON-143 to CON-147), references (CON-148), the thread header (CON-149), the checklist (CON-150, CON-151),
everything in `design.md`'s "Kept as is" row.
