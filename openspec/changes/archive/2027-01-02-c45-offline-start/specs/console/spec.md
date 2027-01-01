## MODIFIED Requirements

### Requirement: CON-38 A new version reaches the open page
The console's static files SHALL be sent with `Cache-Control: no-cache`. An open page SHALL check the build (every minute, when it comes to the front, when it is back online). When it differs, the page SHALL first bring the new build (CON-626) and then reload; when a typed draft stops that, or the new build cannot be kept, it SHALL show a banner with a Reload button instead of staying silent. That button SHALL always lead to the new build.

#### Scenario: New build while a draft is typed
- **GIVEN** the page is open with text in the message box
- **WHEN** the server reports another build
- **THEN** a banner with a Reload button shows and the draft is kept

#### Scenario: The new build cannot be kept
- **GIVEN** a page opened from the phone, and a new build whose files cannot be kept
- **WHEN** the owner presses Reload in the banner
- **THEN** the new build comes from the console

## ADDED Requirements

### Requirement: CON-626 The app opens from the device
After one good visit every start SHALL show the app's page from the device at once, whatever the line does. What is kept SHALL be the page with all files it needs, checked by SHA-256 and of one build, and SHALL replace the set in use only when it is complete. After each start the service worker SHALL bring a newer build in the background, for the next start. It SHALL keep nothing private and no answer that is not the app's page.

#### Scenario: A line that hangs, or none
- **GIVEN** one good visit
- **WHEN** the app is opened while no request gets an answer, or every request fails
- **THEN** its page shows at once

#### Scenario: A new build
- **WHEN** the console has a new build
- **THEN** it comes in the background, only the files that changed are fetched, and the next start uses it

#### Scenario: The build changes half way
- **WHEN** the console is updated, or the line is lost, while a new build is coming
- **THEN** the next start uses the old set, whole, and a later check goes on

#### Scenario: Two consoles on one host
- **WHEN** two consoles are used under two paths of one host
- **THEN** each keeps its own set

#### Scenario: Nothing private
- **WHEN** what the app keeps is read
- **THEN** it has no chat, project name, token or csrf value

### Requirement: CON-627 A start waits for the connection
When the console does not answer at the start, the page SHALL stay, say "Waiting for the connection" in its banner, and ask again by itself: after growing pauses, and at once when the line or the owner is back. Then the start SHALL go on with no reload, in the view of the address, or in the tab pressed meanwhile. A message SHALL stay in the box until then.

#### Scenario: The line comes back
- **GIVEN** the app was opened with no connection at `#sessions`
- **WHEN** the connection is back
- **THEN** the sessions show, the banner is gone, and the page was not loaded again

### Requirement: CON-628 The sign-in works with a kept page
Each start from the device SHALL renew the console's cookie, and SHALL get no data without a valid sign-in. An ended sign-in SHALL lead to the passkey page once and back to the same view (CON-474). Where the console itself must answer (CON-476), the page SHALL be loaded from it and never from the device, with no loop.

#### Scenario: The passkey session is over
- **WHEN** the app is opened from the device at `#settings/general` after the session ended
- **THEN** it goes to the passkey page once, and after it Settings, General is open

#### Scenario: Only the console's cookie is over
- **WHEN** the app is opened from the device
- **THEN** it works, with a new cookie and no passkey

#### Scenario: With no Dalan
- **GIVEN** a local console whose cookie is over
- **WHEN** the app is opened from the device
- **THEN** the console's own words show how to log in, and the page is not loaded again and again

### Requirement: CON-629 The page's files are small on the line
The page and its text files SHALL be sent compressed with gzip to a browser that takes it. Each static file SHALL have an `ETag`, and a browser that has it SHALL get 304 with no body. `static/files.json` SHALL name the files of a build with their size and SHA-256. None of this SHALL answer a request the lock refuses.

#### Scenario: First visit
- **WHEN** a browser that takes gzip loads the page
- **THEN** its text files take less than a third of their size

#### Scenario: No way around the lock
- **WHEN** a request with the right `If-None-Match` has no valid proof
- **THEN** it gets 401, never 304
