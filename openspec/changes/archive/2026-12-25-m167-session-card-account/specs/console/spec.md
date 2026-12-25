## ADDED Requirements

### Requirement: CON-88 A session card shows its account
A session card on the Sessions page SHALL show the account the session itself runs on as a badge (CON-107): the
account's name, "This PC" for the PC's own sign-in, the account's label in its tooltip; a session with no account of its
own SHALL show none (m181: no longer the default account's). When the session runs on a local model (an open chat's pick,
else its last answer's model), the provider SHALL be Ollama, the model badge that model's name and the account "Local".

#### Scenario: Own account
- **GIVEN** a session that last ran on `work` and another with no account of its own
- **WHEN** the owner opens the Sessions page
- **THEN** the first card's account badge reads `work` and the second has none

#### Scenario: Local model
- **GIVEN** a session whose last answer came from the local model `gemma4:latest`, on the account `personal`
- **WHEN** the owner opens the Sessions page
- **THEN** its badges read Ollama, `gemma4` and Local, not `personal`

#### Scenario: Local model before the first answer
- **GIVEN** an open chat on `personal` that picks the local model `gemma4:latest` and has no answer yet
- **WHEN** the owner opens the Sessions page
- **THEN** its model badge reads `gemma4`

### Requirement: CON-89 A session card's rows and action
A session card's rows (CON-107) SHALL all start at the page's start side in both languages; the title keeps its own
reading order. Its one action (CON-111) SHALL sit at the card's top end, a 40 px target (m181: was Archive and Delete
centred on the card).

#### Scenario: Persian title
- **GIVEN** a session with a Persian title on the English page
- **WHEN** the owner opens the Sessions page
- **THEN** the title and the state row start at the same left edge, and the action is at the top right
