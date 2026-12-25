## ADDED Requirements

### Requirement: CON-199 Open pages keep their csrf token, and a refused upload still gets its answer
A page load by a user who already has a good console cookie SHALL keep that cookie's nonce, so the csrf token of
every open page (another tab, the thread pane's frame) stays good. A request refused for its csrf token SHALL have its
body read first (up to the upload limit), so the answer reaches the page and the relay never turns it into HTTP 502.

#### Scenario: Two photos while the thread pane is open
- **GIVEN** the page is open and the thread pane loads the page again in its frame
- **WHEN** the owner sends two photos at once
- **THEN** both go up, with no "bad csrf token" and no "HTTP 502"

#### Scenario: A refused upload
- **WHEN** an upload with a bad csrf token is sent
- **THEN** its answer is 403 "bad csrf token", never a reset line
