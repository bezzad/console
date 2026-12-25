## ADDED Requirements

### Requirement: CON-66 Console design system
The embedded console SHALL use Dalan's shared CSS and its own tokens and component styles. Its actions SHALL use the console Button or the same component class in static markup.

#### Scenario: Shared foundations
- **WHEN** the console's first-party styles and markup are checked
- **THEN** raw pixel lengths and colors SHALL be confined to token definitions
- **AND** actions SHALL use the shared Button component

#### Scenario: Review the components
- **WHEN** a reviewer opens the console component gallery in Persian or English
- **THEN** buttons, icon buttons, status pills, popovers, cards and selection rows SHALL be available to inspect in both themes and on a narrow phone
