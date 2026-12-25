# m323: Each pane of the split has its own usage pill; usage is "used" on every engine

## Why
On a computer a thread opens beside its main session (CON-153). The app header has one usage pill, of the main chat only,
and the thread's header says "Usage limit reached" as text. The owner cannot see or switch the thread's account, and when
the main chat runs Codex and the thread Claude (or two accounts of one engine) the one pill shows only one of them.

## What changes
- CON-329 (new): in the split, the app header has no usage pill. The main chat's header has its own, before the project's
  gear; the thread's header has its own, at the end where the limit text was. Each one is the existing pill (rings and both
  numbers, or a Codex account's name and what is left) of its own session's real engine and account, and opens that
  session's account menu (refresh, switch, limit and reset of that account). One pane and a phone keep the pill in the app
  header, as now.
- CON-330 (new): a limited account shows on its pill: a red border and a clock first, the limit words and the reset time
  in its tooltip and accessible name. In the split the header's limit text and a thread badge that only says the limit go;
  the red state dot stays.
- CON-331 (new): the pills follow at once: a thread change or an account switch redraws its pill, and a refresh in one pane
  gives the other pane the same fresh numbers.
- CON-332 (new): every usage number of the console shows the percent used, as Claude does: Codex windows show the
  console's own `used` (Codex's `usedPercent`) as it is, never turned into "left"; numbers, bars, colours, tooltips and
  both languages say "used". No data and no limits never read as 100% or 0%. The API data stays as it is.
- CON-301, CON-312 renamed and changed to "used"; CON-239, CON-271 say "used" for Codex too.
- CON-119 changes: the exception of CON-329 for the split.
- CON-98 changes: in the split the limit and its reset are on the chat's pill, not in its title.
