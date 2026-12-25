## ADDED Requirements

### Requirement: CON-312 A Codex chat's header shows its quota left
In a chat on Codex the header's account button SHALL show the Codex account's name, its two rings and both numbers
of what is left (CON-301), each coloured by its percent used, like a Claude chat; its tooltip SHALL say "left". The
console SHALL read that quota while the button shows it. No data SHALL show "–", never 0.

#### Scenario: The owner's main chat runs on GPT
- **GIVEN** a chat on the Codex account `gpt` with 4% used of its 5 hours and 30% of its week
- **WHEN** the page shows the chat
- **THEN** the header's account button shows "gpt", two rings and "96% · 70%", without opening any menu
- **AND** its tooltip says "96% left" and "70% left"

#### Scenario: A phone in Persian, dark
- **GIVEN** the same chat on a 390 px screen in Persian and the dark theme
- **WHEN** the page shows it
- **THEN** the button shows the numbers in Persian digits and the page does not scroll sideways

#### Scenario: No numbers yet
- **GIVEN** a chat on a Codex account whose quota could not be read
- **WHEN** the page shows the chat
- **THEN** the button shows "– · –" and empty rings, never 0
