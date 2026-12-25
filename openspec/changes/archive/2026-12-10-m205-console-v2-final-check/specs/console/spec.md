## ADDED Requirements

### Requirement: CON-159 Every approved size fits
Every console screen SHALL fit 320, 390, 768, 1024, 1440 and 1920 px wide and 740×360, in both languages and themes,
with no sideways scroll and no clipped title. A phone on its side (at most 30em high, at least 40em wide) SHALL use the
dock at the start side, so the chat keeps its height.

#### Scenario: A narrow phone
- **WHEN** the console opens at 320 px
- **THEN** no screen scrolls sideways

#### Scenario: A phone on its side
- **WHEN** the console opens at 740×360
- **THEN** the navigation is the dock at the start side and the chat's header, messages and box all show
