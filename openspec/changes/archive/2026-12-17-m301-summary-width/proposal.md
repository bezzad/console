# m301: the chat summary stays inside the screen

## Why
On a phone (390px) a cleared chat's summary block (CON-274) with long thread titles was wider than the screen: the
block is a grid with an `auto` column, so the column took the width of the longest one-line title, the titles were cut
at the screen's edge and the page scrolled sideways.

## What changes
- CON-309 (new): the summary block, its fold and every thread line stay inside the chat's width at 320px and up, in
  both directions: a long title is one line cut with "…", the state icon and the end part always show.
