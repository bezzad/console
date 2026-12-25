# m257: A pull request badge belongs to the thread that made it

## Why
The owner (2026-12-13, iPhone 390 px): the project's main chat showed the badges PR507, PR511, PR512. The main chat only
printed or merged those pull requests; its threads made them. The badges also ran under the header buttons and off the
screen.

## What changes
- CON-222: a pull request link is recorded on the session that printed it, but never on a project's main chat that has
  threads. A thread's PR shows on the thread card, the threads sheet row and the thread's own header. A chat with no
  threads keeps its PRs as before.
- CON-223: the header never overlaps: the PR badges sit in their own row that wraps inside the title area, never under
  the buttons, at 320, 390 and desktop widths, in both directions. A test fails on overlap.
