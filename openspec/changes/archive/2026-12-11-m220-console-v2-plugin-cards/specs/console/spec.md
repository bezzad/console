## ADDED Requirements

### Requirement: CON-174 Plugins as cards like the approved prototype
The Settings page `#settings/plugins` SHALL show each plugin as a card in a grid of two columns (one on a phone). A card SHALL have the plugin's icon, its name with its kind, a pill that says Installed or Not installed, one line about what it does, and a footer with a GitHub button and, while it is not installed, an Install button (or a note that it is for Linux and macOS only). Installing SHALL still need a tap.

#### Scenario: One card per plugin
- **WHEN** the console lists three plugins and one is not installed
- **THEN** the grid shows three cards and only the missing one has Install

#### Scenario: Both languages
- **WHEN** the page is Persian
- **THEN** the cards mirror and the page does not scroll sideways on a phone
