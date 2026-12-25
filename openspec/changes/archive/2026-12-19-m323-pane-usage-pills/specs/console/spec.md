## ADDED Requirements

### Requirement: CON-329 Each pane of the split has its own usage pill
While a thread shows beside its main session on a computer (CON-153), the app header SHALL NOT show the usage pill. The
main chat's header SHALL show its own before the project's gear, and the thread's header its own at its end. Each SHALL be
the existing pill of its own session's engine and account, and a tap SHALL open that session's account menu (CON-75). One
pane and a phone SHALL keep the pill in the app header.

#### Scenario: A Codex main chat and a Claude thread
- **GIVEN** a main chat on the Codex account `gm` and its thread on the Claude account `work`, side by side
- **WHEN** the owner looks at both headers
- **THEN** the main chat's pill shows `gm` and what is left, the thread's pill shows `work`'s rings and numbers
- **AND** the app header has no usage pill

#### Scenario: Two accounts of one engine
- **GIVEN** a main chat on the Claude account `work` and its thread on the Claude account `side`
- **WHEN** the owner taps the thread's pill and picks `work` there
- **THEN** only the thread switches, and its pill shows `work` once the console confirms it
- **AND** the main chat's pill and account stay as they were

#### Scenario: One pane again
- **GIVEN** the split with both pills
- **WHEN** the owner closes the thread, or the window gets narrow
- **THEN** the pill is back in the app header, of the chat on the page

### Requirement: CON-330 A limited account shows on its pill
When a chat's account hit its usage limit (CON-98), its pill SHALL show it with a `--bad` border and a clock before the
rings, and SHALL put the limit words with the reset time first in its tooltip and accessible name. While the pill is in the
chat's header (CON-329) the title SHALL NOT repeat the limit, and a thread badge that only says the limit SHALL NOT show.

#### Scenario: A limited thread beside its main session
- **GIVEN** a thread whose account hit its limit, resetting at 14:30, beside its main session
- **WHEN** the owner looks at the thread's header
- **THEN** its pill has the red border and clock, and its name says "Usage limit reached · resets 14:30"
- **AND** the header has no "Usage limit reached" text, and the main chat's pill is not limited

### Requirement: CON-331 The pills follow at once
A pill SHALL redraw at once when its pane opens another thread or its session's account changes. A refresh of the usage in
one pane SHALL give the other pane the same numbers at once, only between pages of the same console.

#### Scenario: Refresh in the thread
- **GIVEN** the split with both pills
- **WHEN** the owner presses Refresh in the thread's account menu
- **THEN** the main chat's pill shows the same fresh numbers without a reload

### Requirement: CON-332 Usage shows what is used on every engine
Every usage number of the console (pills, account menus, cards, phone) SHALL show the percent used, as Claude does, for
the 5 hours and the week. A Codex window SHALL show the console's own `used` (Codex's `usedPercent`) as it is, never turned
into "left" and back; the number, bar, colour, tooltip and accessible value SHALL say "used". A window with no data, or an
account with no limits, SHALL never show 100% or 0%.

#### Scenario: Left becomes used
- **GIVEN** a Codex account whose page showed "89% left" for 5 hours and "55% left" for the week (11 and 45 used)
- **WHEN** the owner opens its account menu or looks at its pill
- **THEN** they show "11% used" and "45% used", bars of 11% and 45%, green

#### Scenario: The ends
- **GIVEN** Codex windows with 0 and 100 percent used
- **WHEN** the owner opens the menu
- **THEN** they show "0% used" (an empty bar) and "100% used" (a full red bar)
- **AND** a Claude window with 100% used still shows 100%, a full red bar

#### Scenario: No data
- **GIVEN** a Codex account that only reports its week, and one with no limits
- **WHEN** the owner opens the menu
- **THEN** the missing 5 hours says it is unavailable and the other account says why, with no percent

## RENAMED Requirements
- FROM: `### Requirement: CON-301 A Codex quota shows what is left`
- TO: `### Requirement: CON-301 A Codex quota shows what is used`
- FROM: `### Requirement: CON-312 A Codex chat's header shows its quota left`
- TO: `### Requirement: CON-312 A Codex chat's header shows its quota used`

## MODIFIED Requirements

### Requirement: CON-119 The header account follows the page
The header's usage rings SHALL show the page's account: in a chat or thread, that chat's own (or its Codex account or
local model), name and usage in the tooltip; elsewhere the default. In a chat a tap SHALL open that chat's account menu
(CON-75), the current one Active, and a pick SHALL switch only that chat; elsewhere the default's usage panel (CON-182).
The chat header SHALL have no account button, except in the split of CON-329.

#### Scenario: In a chat
- **GIVEN** the default account is `work` and an open chat runs on `pc`
- **WHEN** the owner taps the header's rings in the chat
- **THEN** the rings show `pc`'s usage and its menu marks `pc` Active, and a pick of `work` there switches only that chat
- **AND** on the sessions list the rings show `work` and open its usage panel

#### Scenario: On a phone
- **GIVEN** a chat on a 320 px wide phone
- **WHEN** the owner looks at the chat header
- **THEN** there is no account button on its grey line, and the header's rings are inside the screen

### Requirement: CON-98 A limited account shows on its chat
When Claude says a chat's account hit its usage limit, the chat SHALL show it: its state dot in red on the chat and on
the Sessions page, and the title "Usage limit reached" with the reset time when known; in the split of CON-329 the limit
and its reset SHALL be on the chat's own pill instead of its title (CON-330). It SHALL clear at the reset time, on a new
message or on a switch of the account. The console SHALL NOT switch the account by itself.

#### Scenario: Limit hit
- **GIVEN** a chat on `pc`
- **WHEN** Claude answers with a rejected rate limit that resets at 14:30
- **THEN** the chat's dot is red and the title says "Usage limit reached · resets 14:30"
- **AND** the session's card on the Sessions page says the same in red

#### Scenario: Reset passed
- **GIVEN** a limited chat whose reset time has passed
- **WHEN** the page or the Sessions list reads its state
- **THEN** it shows the normal dot and no limit note

### Requirement: CON-301 A Codex quota shows what is used
A Codex window SHALL show the percent used, as the console gives it (CON-332), like a Claude window; the number, the bar,
its tooltip, `aria-valuenow` and `aria-valuetext` SHALL say the same, and the colour SHALL follow the percent used. A
window with no data SHALL never show 0. A row SHALL use the numbers of its own engine and name: `pc` may be a Claude and a
Codex account at once.

#### Scenario: The example of the request
- **GIVEN** the Codex account `gpt` with 4% used of its 5 hours and 1% of its week
- **WHEN** the owner opens the account menu of a Claude chat
- **THEN** the `gpt` row under "Codex (GPT)" shows 4% and 1% with their reset times

#### Scenario: Left, not used
- **GIVEN** Codex windows with 0, 20, 80 and 100 percent used
- **WHEN** the owner opens the menu
- **THEN** they show the percent used, never left: 0% (an empty bar), 20%, 80% in the warning colour and 100% (a full bar) in red
- **AND** a Claude window with 100% used shows 100%, a full red bar

### Requirement: CON-312 A Codex chat's header shows its quota used
In a chat on Codex the header's account button SHALL show the Codex account's name, its two rings and both numbers
used (CON-332), each coloured by its percent used, like a Claude chat; its tooltip SHALL say "used". The console SHALL
read that quota while the button shows it. No data SHALL show "–", never 0.

#### Scenario: The owner's main chat runs on GPT
- **GIVEN** a chat on the Codex account `gpt` with 4% used of its 5 hours and 30% of its week
- **WHEN** the page shows the chat
- **THEN** the header's account button shows "gpt", two rings and "4% · 30%", without opening any menu
- **AND** its tooltip says "4% used" and "30% used"

#### Scenario: A phone in Persian, dark
- **GIVEN** the same chat on a 390 px screen in Persian and the dark theme
- **WHEN** the page shows it
- **THEN** the button shows the numbers in Persian digits and the page does not scroll sideways

#### Scenario: No numbers yet
- **GIVEN** a chat on a Codex account whose quota could not be read
- **WHEN** the page shows the chat
- **THEN** the button shows "– · –" and empty rings, never 0

### Requirement: CON-239 One grid of AI account cards
Settings → AI accounts SHALL show every Claude account, and every Codex account (when Codex is installed) in one grid of cards,
in the owner's order of each provider (CON-303); the machine's own sign-in (`pc`) is never a card (CON-302). The grid SHALL be
one radio group: a tap on a card SHALL make it the one default for new conversations, of either provider (CON-321). There SHALL be no "Codex
accounts" row; the old Codex address SHALL open AI accounts.

#### Scenario: Card content
- **WHEN** the owner looks at a card
- **THEN** it shows the provider icon, name, "Provider · id", the note, Edit and Remove, a pill "Default" only on the one default, and the 5-hour and weekly bars with "Resets in …": used on both engines (CON-332), or why there are none

#### Scenario: Two providers
- **GIVEN** Claude accounts pc and work (the default), Codex accounts pc, side and gm
- **WHEN** the owner opens AI accounts
- **THEN** three cards share one grid (work, side, gm), only work carries the Default pill, and a tap on side makes it the one default

### Requirement: CON-271 A Claude chat lists the Codex accounts
While Codex is on, a Claude chat's account menu SHALL list the Codex accounts last, under "Codex (GPT)", each with the
code icon, its name and its 5-hour and weekly windows of quota used (CON-332), or "not signed in". A pick SHALL move the
chat to Codex on that account and SHALL show as done only when the console's state says so (CON-95). While Claude
answers, a pick SHALL change nothing.

#### Scenario: Move a chat to Codex
- **GIVEN** an idle Claude chat and a Codex account `gpt`
- **WHEN** the owner opens the chat's account menu and taps `gpt` under "Codex (GPT)"
- **THEN** the rings wait with a skeleton, the console gets the Codex account and the engine, and the chat goes on with Codex on `gpt`
- **AND** new sessions still start on the app's default

#### Scenario: While Claude answers
- **GIVEN** a Claude chat while Claude answers
- **WHEN** the owner taps a Codex account
- **THEN** an error says to stop the answer first and the chat stays on Claude
