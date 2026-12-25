## ADDED Requirements

### Requirement: CON-164 The memory page as the approved prototype
⚙︎ Settings → Memory SHALL show the saved rules count and Export all, "Waiting for your approval" with every rule an
open chat proposed (CON-34) and not yet answered (its project, who suggested it, Save for, Approve & save, Dismiss), the
folders (CON-105), the characters used as a bar, the New rule form that Edit fills, and the code index row. A page
answer SHALL act as the chat's card: only the owner saves, it is audited, the card closes. Remove SHALL ask inline.

#### Scenario: A proposal saved for another project
- **GIVEN** a chat of `work` whose Claude proposed "Keep the box two rows high"
- **WHEN** the owner picks `other` under Save for on ⚙︎ Memory and presses Approve & save
- **THEN** the memory has the rule for `other`, the proposal leaves the page, and the chat's card says it was saved

#### Scenario: Dismiss
- **WHEN** the owner presses Dismiss on a proposal
- **THEN** the memory is unchanged and the proposal leaves the page

#### Scenario: Remove asks first
- **WHEN** the owner presses Remove on a rule
- **THEN** "Remove this rule?" shows under it with Remove rule and Keep rule, and only Remove rule removes it

## MODIFIED Requirements

### Requirement: CON-105 The memory in folders
⚙︎ Settings → Memory SHALL show a folder for all projects first, then one folder per project that has rules, each with
its icon, name, number of rules and a download button. A folder SHALL open and close; open, it SHALL show each rule in
full with Edit and Remove (CON-164). The folder for all projects and the project open now SHALL start open; a save
SHALL keep open what was open.

#### Scenario: Folders
- **GIVEN** a rule for all projects and two for ArcaneBot
- **WHEN** the owner opens ⚙︎ Settings → Memory
- **THEN** "All projects" is open with its rule, and "ArcaneBot" is closed with the number 2 and opens to both rules
