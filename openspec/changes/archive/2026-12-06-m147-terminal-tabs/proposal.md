# m147: terminal tabs

## Why
Owner (2026-12-06): the Terminal tab should work like a Linux terminal: tabs on top, a + that opens a new shell, a × on
each tab that closes it. The Reconnect key goes; the + sits at the top, like the + of the Sessions list.

## What changes
- CON-71 (new): a tab bar above the terminal, one tab per open shell of the PC, a + at its end, a × on each tab.
  Shells live on while the page is away; all of them close together after `shell_idle` with no shell watched.
- CON-49: no Reconnect key; a dropped shell connects again by itself. The tab bar is the only bar above the terminal.
- The page lists the open shells from `/api/state` (`terms`), so a reload or another device sees the same tabs.

## Not changing
- No new setting. Each new shell still needs a fresh login (CON-19).
