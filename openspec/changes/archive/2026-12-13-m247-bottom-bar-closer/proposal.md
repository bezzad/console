# m247: Console bottom bar closer to the bottom edge

## Why
The owner (2026-12-12, iPhone screenshot): on a phone the bottom bar (Projects, Chat, Terminal, Settings) left a big
empty band under it. Its bottom margin was the whole home-bar inset (34px on an iPhone) and at least 12px everywhere
else, so the floating pill stood high above the edge and wasted room.

## What changes
- CON-201: under the bar there is only a small gap (`--space-s`, 8px) on a screen with no home bar (Android, a
  computer browser). With a home bar (iPhone, installed or in Safari) the bar goes down into the home-bar inset and keeps
  12px of it (`--console-space-sm`), enough to clear the home indicator, never the whole inset on top of it.
- Toasts follow the new bar height.
- The console keeps its own rule here; `docs/UI.md` (12px or the home bar) stays for the site.
