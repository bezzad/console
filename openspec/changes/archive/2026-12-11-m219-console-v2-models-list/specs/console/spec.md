## ADDED Requirements

### Requirement: CON-173 Models list like the approved prototype
The Settings page `#settings/models` SHALL start with the default model as one radio list grouped by engine, and then list the available engines and models as a card per engine with switches. Choosing a model in the radio list SHALL save the same default of new sessions that the Chat page saves, and SHALL NOT change an open session.

#### Scenario: Pick the default model
- **WHEN** the owner picks a model in the radio list
- **THEN** that model is marked and the engine and model are saved as the default of new sessions

#### Scenario: Engines and models
- **WHEN** the page shows the available models
- **THEN** each engine is a card with its count, Turn all on or off, a switch for the engine and one switch per model, and a model that is off is not in the radio list

#### Scenario: Both languages
- **WHEN** the page is Persian
- **THEN** the lists mirror and the numbers are in page digits
