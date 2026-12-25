## MODIFIED Requirements
### Requirement: CON-424 Stable connection rows
Each connection SHALL place kind, ping and whether it is in use in one wrapping group below the name. Test ping, in the head and in each row, SHALL stand at the inline-start edge of its box's content and the other actions at the inline-end edge, on one centre line where they fit; else they wrap as whole buttons. The list SHALL accept more than ten entries by default.

#### Scenario: Phone
- **WHEN** an active and idle connection have different name lengths
- **THEN** their badge groups share the same starting edge and the header has no count

#### Scenario: Test ping
- **WHEN** the page shows in English, or in Persian
- **THEN** every Test ping button touches the left, or the right, content edge of its box, with no sideways scroll at 320 px
