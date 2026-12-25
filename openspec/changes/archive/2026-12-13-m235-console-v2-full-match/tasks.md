# Checklist: prototype vs app (2026-12-12, app at main aca77cb, console 2.102.0)

Columns: prototype | app now. `[ ]` open, `[x]` fixed (PR), `[-]` not built (reason). Screenshots side by side: project
files `console-v2/m235/`.

## A. Every screen
- [x] A1 (m236) Buttons | proto: filled `surface-2`, 1px `--line`, 38px, 14px, weight 550, icon + word | app: outline, strong `--control-line`, 40px, 15px, weight 400, no icon
- [x] A2 (m236) Small buttons | proto: 32px, 12.8px, weight 550, filled | app: 32px, 14px, weight 400, outline
- [x] A3 (m236) Fields, selects, search | proto: filled `surface-2`, soft border, search has a magnifier | app: canvas colour, strong border, no magnifier
- [x] A4 (m236) Type scale | proto: base 16px, row title 14.4px/500, note 12.8px, menu row 14px with 12×14 padding | app: base 15px, everything ×0.95 (14.25px, 7.5×11.25)
- [x] A5 (m236) Text centred in every control (owner: "button text sticks to the top") | measured with ink rows, ±1px, every page, both fonts | add a test
- [x] A6 (m236) Desktop dock | proto: 84px, 65×62 items, icon + label always, weight 550, active = tile + accent bar on the wall edge (left in en, right in fa) | app: 76px, 67×56, labels hidden when "mobile labels" is off, no wall bar
- [x] A7 (m236) Dock icons | proto: plain folder / chat / terminal / cog | app: animated chat bubble with dots
- [x] A8 (m236) Brand mark | proto: a button in the dock top; a click turns it over to Dalan's green gate and back | app: static C mark
- [x] A9 (m236) Top bar | proto: "Dalan" 650, usage button 44px with 5px padding, red numbers near the limit | app: "Dalan" 900, extra "🤖 Claude", usage 36px
- [x] A10 (m236) Phone tab bar | proto: the tab of the section (Projects inside a project, its parent or thread) | app: Chat lit inside a project chat and a thread

## B. Projects (list, New project, project page)
- [x] B1 (m237) Desktop Projects tab | proto: the selected project's parent session in the middle | app: "New chat" with general chats (Waiting, Active) beside the project list
- [x] B2 (m237) Project row | proto: icon, name, "N active threads" (else goal), selected = brand-soft + brand border, a small pin mark only when pinned | app: gear + pin always visible, grey selected block, "No active thread"
- [x] B3 (m237) New project | proto: dialog: name, goal (optional), folded icon and colour, Folders & repositories with Add local folder, dashed empty box, Cancel / Create project | app: goes to the old Projects management page
- [x] B4 (m237) Old Projects management page (Manage project) | proto: no such page; project settings dialog from the project's gear | app: long unstyled list (plugins drop-downs, folder inputs, New project name / First folder / Make project)
- [x] B5 (m237) "New project" | proto: fixed at the column bottom over a divider; fa "پروژهٔ جدید" | app: after the list; "پروژه‌ی جدید"
- [x] B6 (m237) Search projects | proto: magnifier, filled | app: none, outline

## C. Project parent chat
- [x] C1 (m255; owner m253: "Main chat · Persistent" / «گفت‌وگوی اصلی · پایدار», no "parent session") Header subtitle | proto: "Parent session · Persistent" / «سشن مادر · پایدار» | app: "● Dalan · Main session" / «سشن اصلی»
- [-] C2 (m255: the real model after Claude's first answer, CON-133; before it no backend knows it) Composer model button | proto: the real model name (Sonnet) | app: "Default model"
- [x] C3 (m255) Model menu | proto: popover "Engine & model", groups by engine with their icons, readable names, a check, "Manage models" | app: "This session's model", boxed raw ids, "Active" pill, a note
- [-] C4 (owner, m246: the account lives in the header's usage rings, CON-119) Account chip | proto: "Conversation settings" (Model, Account, Reasoning effort; Cancel / Apply to this conversation) | app: account popover
- [x] C5 (m255) Thread result | proto: only the result card under the arrow | app: also a dashed box with the raw "[Console thread] The thread … is done" text
- [-] C6 (owner m253, CON-221: no buttons under an answer; Copy only on code) Under each answer | proto: copy and details (i) | app: copy only
- [x] C7 (m255: cumulative tokens; the cost only when Claude gave one) Context popover | proto: big percent, meter, current / capacity / remaining / cumulative tokens | app: two lines
- [x] C8 (m238) "Session continues" line | proto: none | app: shown
- [x] C9 (m255) Mic | proto: plain mic; dictation language in its menu | app: "EN"/"FA" badge on the mic
- [x] C10 (m255: checked, 38 px against 37 px) Chat header project tile | proto: the project's icon tile at the start | app: same (ok); check sizes
- [x] C11 (m255, owner 2026-12-13) The main session's header: no threads button (it counted only working threads, "1" against the chip's "12") and no ⋯; the gear stays; the chip counts all threads, CON-216

## D. Threads panel
- [x] D1 (CON-161, already in main: the model when known and the time) Card meta | proto: model name + relative time | app: "Default model", no time
- [x] D2 (CON-161, already in main) Groups | proto: Running, Waiting on you, Queued, Blocked (lock, "Blocked by …"), Resolved, Cancelled | app: no Blocked / Cancelled group
- [-] D3 (the percent only from the thread's real checklist) Running progress bar and percent | `[-]` no real progress number (spec: no fake percent)

## E. Thread (worker) chat
- [x] E1 (m256) Header | proto: back, title, one status pill, ⋯ | app: also a gear and an account / project line under the title (spec 06: none)
- [x] E2 (m256) Empty thread | proto: Today line, icon, title and one line | app: blank

## F. Chat tab (general chats)
- [x] F1 (m238) List head | proto: check (select) on the title row beside collapse; search with magnifier; "All apps" beside search (phone too) | app: check beside search; no apps select on phone
- [x] F2 (m238) Sections | proto: one label "GENERAL CONVERSATIONS" (small caps label) | app: folding groups Pinned / Waiting / Active
- [x] F3 (m238) Card | proto: chat icon (monitor for a local model), title, preview, state word (Ready / Waiting on you / Limit reached in colour) + model chip + app chip, "account · time", small pin and archive at the bottom end; selected = brand border + tint | app: no icon, provider + model chips, big filled pin
- [x] F4 (m238) "New chat" | proto: fixed at the bottom over a divider | app: after the list
- [x] F5 (m238) Chat header | proto: chat icon tile, title, "General chat", account chip, archive, ⋯ | app: no tile, no archive
- [x] F6 (m238) Empty chat | proto: Today line, chat icon, "A little room to think", one line | app: title "New chat" and a long explanation
- [x] F7 (m238) Desktop Chat tab | proto: opens a general chat | app: can show a project's main session beside the chat list

## G. Terminal
- [x] G1 (m262) Tabs | proto: raised tabs joined to the toolbar, status dot, ×; square + at the start | app: bordered pills
- [x] G2 (m262) Toolbar | proto: trash, copy, search, rename, folder + working folder (~) | app: folder + shell name
- [x] G3 (m262) Phone keys | proto: even 6-column grid; ↑ ↓ on row 1, ← → on row 2 | app: round arrow keys
- [-] G4 Command chips (git status, …) | history removed on purpose (owner, 2026-12-11)

## H. Settings frame
- [x] H1 (m263) Phone settings list | proto: flat rows over dividers, no box, no values at the end | app: one boxed card with values
- [x] H2 (m263) Desktop settings menu | proto: head with collapse button | app: no collapse; Sign out kept (shipped)
- [x] H3 (m263) Phone page head | proto: ‹ back + title, full-width divider | app: indented divider
- [x] H4 (m263) Rows in a box | proto: 1px dividers between rows | app: no dividers

## I. General
- [x] I1 (m263) Manage project | proto: small filled button | app: outline
- [-] I2 Start with your computer, Push notifications | no console backend

## J. AI accounts
- [x] J1 (m264) One grid | proto: Claude, Codex and This PC cards together; provider icon; "Claude · id"; note; "Resets in …"; "Claude default" pill, Edit, Remove | app: Codex behind a "Codex accounts ›" row, user icon, Default badge
- [x] J2 (m264) Head | proto: grey outline "Defaults for new conversations" + "Add AI account" | app: brand pill, refresh, long explanation
- [x] J3 (m264) Add AI account | proto: a card under the grid, two columns | app: four columns on top
- [x] J4 (m264) Footer note on quotas | proto: shown | app: none

## K. Models
- [x] K1 (m264) Model rows | proto: icon, readable name, one-line note, round check | app: raw ids ("sonnet", "Default default")

## L. Token history
- [x] L1 (m265) Filters | proto: three chip rows (range / engine / apps) | app: one row
- [x] L2 (m265) Stray "null" text under the chart | app bug
- [-] L3 Example cost card | no real cost data (kept out on purpose, CON-170)

## M. Memory
- [-] M1 (not done: no concrete difference listed, needs a side by side screenshot) Spacing and the New rule form against the prototype's cards

## N. Plugins
- [-] N1 (kept: the select switches the project; the page has no other way to pick one) Project | proto: the current project as a label (icon + name) | app: a select
- [-] N2 (Uninstall and Reindex need a console backend; GitHub kept) Card actions | proto: Uninstall, Reindex | app: GitHub; `[-]` Uninstall / Reindex need a backend

## O. Devices
- [x] O1 (m265: only the extra line removed; the device name field and Primary need a backend) Device name field before Device type; connected devices with Primary / Revoke | app: no name field; extra line "The devices that can open this console."
- [-] O2 Notifications box | no push

## P. Appearance
- [-] P1 (not done: no concrete difference listed, needs a side by side screenshot) Custom colour tile icon and theme card height

## Q. Language
- [x] Q1 (m265) Section names «زبان رابط کاربری», «ورودی صوتی»; no extra paragraph; rows without icons; filled select

## R. Console
- [x] R1 (m265) Hero "Dalan Console v2"; Restart / Hard refresh / Updates buttons with icons; "Check for update" row in Maintenance; short notes

## Status (2026-12-13)
- Closed: every line is fixed (m236 to m265) or not built with its reason.
- Not built (no backend): C2, D3, I2, L3, N2, O1 (device name and Primary), O2. Kept by the owner: C4, C6, G4, N1.
- M1 and P1 list no concrete difference: left as they are.
