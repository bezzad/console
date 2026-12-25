## ADDED Requirements

### Requirement: CON-53 Check for update from the page
Under the agent's launcher (`dalan start`, the service), ⚙︎ Settings → Console SHALL have a **Check for update** button beside Restart. It SHALL run the download of `dalan update` (AGT-26, AGT-32), show each step live on the button, let the launcher switch with its health check (AGT-30), and load the page again with the version now running. Only the owner SHALL reach it, and each run SHALL be audited.

#### Scenario: A new release
- **GIVEN** the service runs 2.5.0 and the server's release is 2.6.0
- **WHEN** the owner presses Check for update
- **THEN** the button shows checking, the download's percent, the signature check, then "2.5.0 → 2.6.0 · Restarting…"; the launcher switches to 2.6.0 and the page says "Updated: 2.5.0 → 2.6.0"

#### Scenario: Downloaded before by the CLI
- **GIVEN** `dalan update` made 2.6.0 current while 2.5.0 still runs
- **WHEN** the owner presses Check for update
- **THEN** nothing is downloaded again and the agent restarts into 2.6.0

#### Scenario: Up to date or a failed check
- **WHEN** the release is the version that runs, or its signature or file is wrong
- **THEN** a toast says so and nothing restarts

#### Scenario: Run by hand
- **GIVEN** a console run with `dalan console serve`
- **THEN** the button is not shown and `POST /api/update` answers 409
