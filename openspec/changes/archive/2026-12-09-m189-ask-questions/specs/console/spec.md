## ADDED Requirements

### Requirement: CON-132 The model's questions
When Claude asks through its `AskUserQuestion` tool, the console SHALL NOT show Allow and Deny. It SHALL show a question card and open a question form in a `dialog.modal`; Send SHALL allow the tool with `updatedInput` = the questions plus `answers`, and Cancel SHALL deny it with a message that the owner did not answer.

#### Scenario: The form
- **GIVEN** a question (1 to 4, each with a header, 2 to 4 options with a label and a description, and `multiSelect`)
- **THEN** the form shows per question its header as a chip, the question, the options (radio, or check boxes when many) each with its description, and Other with a text box; Send is off until every question has an answer
- **AND** Esc closes the form and keeps the question; the card opens it again; a page that opens later sees it again

#### Scenario: One answer and many
- **GIVEN** Claude asks "Which colour?" (one) and "Which sizes?" (many)
- **WHEN** the owner picks "Green", then "S" and "M", and presses Send
- **THEN** Claude's tool is allowed with `answers` `{"Which colour?": "Green", "Which sizes?": "S, M"}` and the card says it was answered

#### Scenario: Other
- **WHEN** the owner picks Other and types "Teal"
- **THEN** the answer of that question is "Teal"

#### Scenario: Cancel
- **WHEN** the owner presses Cancel
- **THEN** the tool is denied with a message that the owner did not answer, and the card says so

#### Scenario: Only real answers
- **WHEN** a page sends answers for a question Claude did not ask, or an empty answer
- **THEN** the console drops that answer, and Send stays disabled on the page until every question has an answer

#### Scenario: The tool's card in words
- **GIVEN** the chat shows the `AskUserQuestion` tool card
- **THEN** it shows each question (header, question, option labels) in its own reading direction, never the raw JSON
- **AND** after its result each question with the chosen answer, or "Closed without an answer" when Claude got none

#### Scenario: Codex
- **GIVEN** a Codex turn (`codex exec`)
- **THEN** there is no question to show: Codex does not ask the owner during a turn
