# m274: The main chat's header: no subtitle, the dot after the name

## Why
The owner (2026-12-14, iPhone, 2.134.0): under a project's name in its main chat the header says "Main chat · Persistent"
with a green dot. The words are not needed; only the state (the dot) matters.

## What changes
- CON-254: a project's main chat has no grey line under its name. The state dot (green, orange or red, its state in words
  as its tooltip) sits on the name's line, right after the name. The name is centred on the project's tile; RTL mirrors LTR.
- CON-163 and CON-215 no longer name "Main chat · Persistent". The unused words leave `i18n.js`.

No new setting.
