## ADDED Requirements

### Requirement: CON-170 Token history inside Settings as the approved prototype
Token history SHALL be the Settings page `#settings/tokens`, with the Settings menu and the page heading, and Back to the Settings list on a phone. Its parts SHALL be Settings sections (a title over one bordered box): the filter chips, three stat cards, "Tokens per day" with each engine's total, By app, Tokens by type, Breakdown and Totals. The old address `#tokens` SHALL open the page.

#### Scenario: Parts in order
- **WHEN** the page shows data
- **THEN** the filters come first, then the stat cards (tokens processed, output tokens, sessions), the chart section, By app, Tokens by type, Breakdown and Totals

#### Scenario: Opened from Settings
- **WHEN** the owner presses the Token history row in Settings
- **THEN** the address is `#settings/tokens`, the Settings menu stays and the stat cards, chart and tables show

#### Scenario: Old address
- **WHEN** the console is opened at `#tokens`
- **THEN** it shows the Token history page of Settings

#### Scenario: Both languages
- **WHEN** the page is Persian
- **THEN** the sections mirror, and numbers are in page digits, left to right inside
